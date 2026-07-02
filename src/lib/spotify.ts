import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { getAppUrl, getOptionalEnv, requireEnv } from "@/lib/env";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Round, SpotifyConnection, Submission } from "@/lib/domain";

const SPOTIFY_ACCOUNTS = "https://accounts.spotify.com";
const SPOTIFY_API = "https://api.spotify.com/v1";

export const SPOTIFY_SCOPES = [
  "playlist-modify-private",
  "user-read-private",
] as const;

type TokenResponse = {
  access_token: string;
  token_type: "Bearer";
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

type SpotifyProfile = {
  id: string;
  display_name?: string;
};

export type SpotifySearchTrack = {
  id: string;
  uri: string;
  spotify_url: string;
  track_name: string;
  artist_names: string;
  album_name: string;
  artwork_url: string | null;
  duration_ms: number;
};

function spotifyClientId() {
  return requireEnv("SPOTIFY_CLIENT_ID");
}

function spotifyClientSecret() {
  return requireEnv("SPOTIFY_CLIENT_SECRET");
}

export function spotifyRedirectUri() {
  return (
    getOptionalEnv("SPOTIFY_REDIRECT_URI") ||
    `${getAppUrl()}/api/spotify/callback`
  );
}

function authHeader() {
  return `Basic ${Buffer.from(`${spotifyClientId()}:${spotifyClientSecret()}`).toString("base64")}`;
}

async function tokenRequest(body: URLSearchParams) {
  const response = await fetch(`${SPOTIFY_ACCOUNTS}/api/token`, {
    method: "POST",
    headers: {
      Authorization: authHeader(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const payload = (await response.json()) as TokenResponse & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "Spotify token request failed.");
  }
  return payload;
}

export function buildSpotifyAuthorizeUrl(state: string) {
  const url = new URL(`${SPOTIFY_ACCOUNTS}/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", spotifyClientId());
  url.searchParams.set("scope", SPOTIFY_SCOPES.join(" "));
  url.searchParams.set("redirect_uri", spotifyRedirectUri());
  url.searchParams.set("state", state);
  return url;
}

export async function exchangeSpotifyCode(code: string) {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: spotifyRedirectUri(),
    }),
  );
}

async function refreshSpotifyToken(refreshToken: string) {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

async function spotifyFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
) {
  const response = await fetch(`${SPOTIFY_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  const text = await response.text();
  let payload: (T & { error?: { message?: string } | string }) | null = null;
  try {
    payload = text
      ? (JSON.parse(text) as T & { error?: { message?: string } | string })
      : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const method = init.method ?? "GET";
    const message =
      typeof payload?.error === "string"
        ? payload.error
        : payload?.error?.message ?? response.statusText;
    const detail =
      text && !text.includes(message) ? ` ${text.slice(0, 300)}` : "";
    throw new Error(
      `Spotify ${method} ${path} failed (${response.status}): ${message}${detail}`,
    );
  }

  return payload as T;
}

export async function getSpotifyProfile(accessToken: string) {
  return spotifyFetch<SpotifyProfile>("/me", accessToken);
}

export async function saveSpotifyConnection({
  connectedBy,
  token,
}: {
  connectedBy: string;
  token: TokenResponse;
}) {
  const profile = await getSpotifyProfile(token.access_token);
  const db = createAdminClient();

  await db
    .from("spotify_connections")
    .update({ is_active: false })
    .eq("is_active", true);

  const { error } = await db.from("spotify_connections").insert({
    connected_by: connectedBy,
    spotify_user_id: profile.id,
    display_name: profile.display_name ?? profile.id,
    refresh_token_encrypted: encryptSecret(token.refresh_token ?? ""),
    access_token_encrypted: encryptSecret(token.access_token),
    token_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    scopes: token.scope,
    is_active: true,
  });

  if (error) throw error;
}

export async function getActiveSpotifyConnection() {
  const db = createAdminClient();
  const { data, error } = await db
    .from("spotify_connections")
    .select("*")
    .eq("is_active", true)
    .maybeSingle<SpotifyConnection & {
      refresh_token_encrypted: string;
      access_token_encrypted: string | null;
    }>();

  if (error) throw error;
  return data;
}

export async function getSpotifyAccessToken() {
  const connection = await getActiveSpotifyConnection();
  if (!connection) {
    throw new Error("Spotify is not connected.");
  }

  if (
    connection.access_token_encrypted &&
    connection.token_expires_at &&
    new Date(connection.token_expires_at).getTime() > Date.now() + 60_000
  ) {
    return decryptSecret(connection.access_token_encrypted);
  }

  const refreshToken = decryptSecret(connection.refresh_token_encrypted);
  const token = await refreshSpotifyToken(refreshToken);
  const db = createAdminClient();
  await db
    .from("spotify_connections")
    .update({
      access_token_encrypted: encryptSecret(token.access_token),
      refresh_token_encrypted: encryptSecret(token.refresh_token ?? refreshToken),
      token_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
      scopes: token.scope || connection.scopes,
    })
    .eq("id", connection.id);

  return token.access_token;
}

async function getClientCredentialsToken() {
  const token = await tokenRequest(
    new URLSearchParams({
      grant_type: "client_credentials",
    }),
  );
  return token.access_token;
}

export async function searchSpotifyTracks(query: string) {
  const connection = await getActiveSpotifyConnection().catch(() => null);
  const accessToken = connection
    ? await getSpotifyAccessToken()
    : await getClientCredentialsToken();

  const url = new URL("/v1/search", SPOTIFY_API);
  url.searchParams.set("q", query);
  url.searchParams.set("type", "track");
  url.searchParams.set("limit", "10");
  url.searchParams.set("market", getOptionalEnv("SPOTIFY_MARKET") || "GB");

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const parsed = spotifySearchResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("Unexpected response shape from Spotify search.");
  }

  if (!response.ok) {
    throw new Error(parsed.data.error?.message ?? "Spotify search failed.");
  }

  // Spotify can return `null` entries (e.g. unavailable/relinked tracks); drop
  // them rather than failing the whole search.
  return (parsed.data.tracks?.items ?? [])
    .filter((track): track is SpotifySearchTrackPayload => track !== null)
    .map<SpotifySearchTrack>((track) => ({
      id: track.id,
      uri: track.uri,
      spotify_url: track.external_urls.spotify,
      track_name: track.name,
      artist_names: track.artists.map((artist) => artist.name).join(", "),
      album_name: track.album.name,
      artwork_url: track.album.images[0]?.url ?? null,
      duration_ms: track.duration_ms,
    }));
}

const spotifySearchTrackSchema = z.object({
  id: z.string(),
  uri: z.string(),
  name: z.string(),
  duration_ms: z.number().int().nonnegative(),
  external_urls: z.object({ spotify: z.string() }),
  artists: z.array(z.object({ name: z.string() })).min(1),
  album: z.object({
    name: z.string(),
    images: z.array(z.object({ url: z.string() })).default([]),
  }),
});

type SpotifySearchTrackPayload = z.infer<typeof spotifySearchTrackSchema>;

const spotifySearchResponseSchema = z.object({
  tracks: z
    .object({
      items: z.array(spotifySearchTrackSchema.nullable()).default([]),
    })
    .optional(),
  error: z.object({ message: z.string().optional() }).optional(),
});

export async function createSpotifyPlaylist(round: Round, accessToken: string) {
  const body = playlistPayload(round);

  try {
    return await postSpotifyPlaylist(accessToken, body);
  } catch (error) {
    if (
      body.description &&
      error instanceof Error &&
      error.message.includes("failed (400)")
    ) {
      return postSpotifyPlaylist(accessToken, {
        name: body.name,
        public: body.public,
      });
    }

    throw error;
  }
}

function postSpotifyPlaylist(
  accessToken: string,
  body: { name: string; public: boolean; description?: string },
) {
  return spotifyFetch<{
    id: string;
    external_urls: { spotify: string };
    snapshot_id: string;
  }>("/me/playlists", accessToken, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function playlistPayload(round: Round) {
  const name = normalizeSpotifyText(`Mixtape Club: ${round.title}`, 120);
  const description = normalizeSpotifyText(round.prompt, 300);

  return {
    name: name || "Mixtape Club",
    ...(description ? { description } : {}),
    public: false,
  };
}

function normalizeSpotifyText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export async function replaceSpotifyPlaylistItems(
  playlistId: string,
  uris: string[],
  accessToken: string,
) {
  const [firstChunk, ...remainingChunks] = chunk(uris, 100);
  const replace = await spotifyFetch<{ snapshot_id: string }>(
    `/playlists/${playlistId}/tracks`,
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify({ uris: firstChunk ?? [] }),
    },
  );

  let snapshotId = replace.snapshot_id;
  for (const nextChunk of remainingChunks) {
    const appended = await spotifyFetch<{ snapshot_id: string }>(
      `/playlists/${playlistId}/items`,
      accessToken,
      {
        method: "POST",
        body: JSON.stringify({ uris: nextChunk }),
      },
    );
    snapshotId = appended.snapshot_id;
  }

  return snapshotId;
}

export async function syncRoundPlaylist({
  round,
  actorMemberId,
  advanceToVoting = false,
}: {
  round: Round;
  actorMemberId?: string | null;
  advanceToVoting?: boolean;
}) {
  const db = createAdminClient();

  try {
    const accessToken = await getSpotifyAccessToken();
    const { data: submissions, error: submissionsError } = await db
      .from("submissions")
      .select("*")
      .eq("round_id", round.id)
      .not("confirmed_at", "is", null)
      .returns<Submission[]>();

    if (submissionsError) throw submissionsError;

    const ordered = deterministicPlaylistOrder(
      submissions ?? [],
      round.playlist_order_seed,
    );
    let playlistId = round.spotify_playlist_id;
    let playlistUrl = round.spotify_playlist_url;

    if (!playlistId) {
      const playlist = await createSpotifyPlaylist(round, accessToken);
      playlistId = playlist.id;
      playlistUrl = playlist.external_urls.spotify;
    }

    const snapshotId = await replaceSpotifyPlaylistItems(
      playlistId,
      ordered.map((submission) => submission.spotify_track_uri),
      accessToken,
    );

    const positionUpdates = await Promise.all(
      ordered.map((submission, index) =>
        db
          .from("submissions")
          .update({ playlist_position: index + 1 })
          .eq("id", submission.id),
      ),
    );
    const positionUpdateError = positionUpdates.find((result) => result.error)?.error;
    if (positionUpdateError) throw positionUpdateError;

    const { error } = await db
      .from("rounds")
      .update({
        spotify_playlist_id: playlistId,
        spotify_playlist_url: playlistUrl,
        spotify_snapshot_id: snapshotId,
        last_playlist_synced_at: new Date().toISOString(),
        last_playlist_sync_error: null,
        status:
          advanceToVoting && round.status === "submissions_open"
            ? "listening_voting"
            : round.status,
      })
      .eq("id", round.id);

    if (error) throw error;

    if (actorMemberId) {
      await db.from("admin_audit_events").insert({
        actor_member_id: actorMemberId,
        action: "spotify.playlist_synced",
        entity_type: "round",
        entity_id: round.id,
        metadata: { playlist_id: playlistId, snapshot_id: snapshotId },
      });
    }

    return {
      playlistId,
      playlistUrl,
      snapshotId,
      submissionCount: ordered.length,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spotify sync failed.";
    await db
      .from("rounds")
      .update({ last_playlist_sync_error: message })
      .eq("id", round.id);
    throw new Error(message);
  }
}

export function deterministicPlaylistOrder(
  submissions: Submission[],
  seed: string,
) {
  return [...submissions].sort((a, b) => {
    const aHash = hash(`${seed}:${a.id}:${a.spotify_track_id}`);
    const bHash = hash(`${seed}:${b.id}:${b.spotify_track_id}`);
    return aHash.localeCompare(bHash);
  });
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function chunk<T>(items: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
