/**
 * One-off importer for historical Music League seasons.
 *
 * Music League only exports each song's TOTAL score per round, never the
 * per-voter breakdown, so we cannot reconstruct ballots. Instead we store the
 * per-song total on the submission (`historical_points`) and mark the round
 * `is_historical`. Score-based views fold these in; giver/flow views stay
 * allocation-only and therefore ignore this history. See the migration
 * `20260702120000_add_historical_import_fields.sql`.
 *
 * Provide the season data in `scripts/history-data.json` (see
 * `scripts/history-data.example.json` for the expected shape) and map each
 * submitter label to a member below.
 *
 * Run (Node 20+, from the repo root):
 *
 *   HISTORY_MEMBER2_EMAIL=member2@example.com \
 *   HISTORY_MEMBER3_EMAIL=member3@example.com \
 *   npx tsx --env-file=.env.local scripts/import-history.ts --reset
 *
 * Flags:
 *   --reset        delete existing historical rounds first (idempotent re-run)
 *   --dry-run      resolve + enrich everything but write nothing to the DB
 *   --limit=N      only process the first N rounds (quick Spotify sanity check)
 *
 * Requires env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY,
 * SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET. Optional: SPOTIFY_MARKET (default GB).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/**
 * Maps each "Submitter" label in the data file to a member. We upsert each
 * member's invite (keeps them "active" for analytics) and look up the profile
 * by email. `create` provisions an auth user as a safety net if a profile is
 * somehow missing. Emails and display names are overridable by env. Adjust the
 * keys below to match the submitter labels in your own `history-data.json`.
 */
const MEMBERS: Record<
  string,
  { email: string; displayName: string; create: boolean; isAdmin?: boolean }
> = {
  Member1: {
    email: process.env.HISTORY_MEMBER1_EMAIL || "admin@example.com",
    displayName: process.env.HISTORY_MEMBER1_NAME || "Member One",
    create: false,
    isAdmin: true,
  },
  Member2: {
    email: process.env.HISTORY_MEMBER2_EMAIL || "member2@example.com",
    displayName: process.env.HISTORY_MEMBER2_NAME || "Member Two",
    create: false,
  },
  Member3: {
    email: process.env.HISTORY_MEMBER3_EMAIL || "member3@example.com",
    displayName: process.env.HISTORY_MEMBER3_NAME || "Member Three",
    create: false,
  },
};

// Rounds to skip entirely (e.g. "Scene and Heard (failed)" — a mis-started
// round with only one member's tracks and no recorded scores).
const SKIP_ROUNDS = new Set<number>([44]);

// Two known anchors let us interpolate plausible round dates by round number:
// R9 "The Sound of Christmas" ~ late Dec 2023, R49 "Best of 2024" ~ mid Jan 2025.
const DATE_ANCHORS = [
  { round: 9, date: new Date("2023-12-20T18:00:00.000Z") },
  { round: 49, date: new Date("2025-01-15T18:00:00.000Z") },
];

const SPOTIFY_MARKET = process.env.SPOTIFY_MARKET || "GB";
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Row = {
  round: number;
  title: string;
  artist: string;
  song: string;
  album: string | null;
  submitter: string;
  score: number | null;
};

type EnrichedTrack = {
  spotify_track_id: string;
  spotify_track_uri: string;
  spotify_url: string;
  track_name: string;
  artist_names: string;
  album_name: string | null;
  artwork_url: string | null;
  duration_ms: number;
  matched: boolean;
};

// ---------------------------------------------------------------------------
// Args / paths
// ---------------------------------------------------------------------------

const args = new Set(process.argv.slice(2));
const RESET = args.has("--reset");
const DRY_RUN = args.has("--dry-run");
const limitArg = [...args].find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : Infinity;

const here = fileURLToPath(new URL(".", import.meta.url));
const DATA_PATH = `${here}history-data.json`;
const CACHE_PATH = `${here}spotify-cache.json`;

// ---------------------------------------------------------------------------
// Spotify (client-credentials search, mirrors src/lib/spotify.ts)
// ---------------------------------------------------------------------------

const spotifyCache: Record<string, EnrichedTrack | null> = existsSync(CACHE_PATH)
  ? JSON.parse(readFileSync(CACHE_PATH, "utf-8"))
  : {};
let cacheDirty = 0;

function saveCache() {
  writeFileSync(CACHE_PATH, JSON.stringify(spotifyCache, null, 0));
  cacheDirty = 0;
}

let spotifyToken: { value: string; expiresAt: number } | null = null;

async function getSpotifyToken(): Promise<string> {
  if (spotifyToken && spotifyToken.expiresAt > Date.now() + 30_000) {
    return spotifyToken.value;
  }
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id) throw new Error("Missing SPOTIFY_CLIENT_ID.");
  if (!secret) throw new Error("Missing SPOTIFY_CLIENT_SECRET.");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !json.access_token) {
    throw new Error(`Spotify token failed: ${json.error ?? res.statusText}`);
  }
  spotifyToken = {
    value: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  return spotifyToken.value;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Strip Spotify's " - Remaster / Live / ... " qualifiers to improve match rate.
function cleanTitle(value: string): string {
  return value.replace(/\s*-\s*(remaster|live|mono|stereo|edit|version|mix|deluxe).*$/i, "").trim();
}

function firstArtist(value: string): string {
  return value.split(",")[0].split("&")[0].trim();
}

function scoreCandidate(
  candidate: { name: string; artists: string },
  song: string,
  artist: string,
): number {
  const n = candidate.name.toLowerCase();
  const wantN = song.toLowerCase();
  const cleanN = cleanTitle(song).toLowerCase();
  let s = 0;
  if (n === wantN) s += 5;
  else if (n === cleanN) s += 4;
  else if (n.includes(cleanN) || cleanN.includes(n)) s += 2;
  const a = candidate.artists.toLowerCase();
  const wantA = firstArtist(artist).toLowerCase();
  if (a.includes(wantA) || wantA.includes(firstArtist(a))) s += 3;
  return s;
}

async function spotifySearch(row: Row): Promise<EnrichedTrack | null> {
  const key = `${row.artist}|||${row.song}|||${row.album ?? ""}`;
  if (key in spotifyCache) return spotifyCache[key];

  const query = `${cleanTitle(row.song)} ${firstArtist(row.artist)}`;
  const url = new URL("https://api.spotify.com/v1/search");
  url.searchParams.set("q", query);
  url.searchParams.set("type", "track");
  url.searchParams.set("limit", "10");
  url.searchParams.set("market", SPOTIFY_MARKET);

  let result: EnrichedTrack | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const token = await getSpotifyToken();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after") ?? "2") * 1000 + 250;
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      await sleep(500);
      continue;
    }
    const json = (await res.json()) as {
      tracks?: {
        items: Array<{
          id: string;
          uri: string;
          name: string;
          duration_ms: number;
          external_urls: { spotify: string };
          artists: Array<{ name: string }>;
          album: { name: string; images: Array<{ url: string }> };
        } | null>;
      };
    };
    const items = (json.tracks?.items ?? []).filter((t): t is NonNullable<typeof t> => t !== null);
    let best: (typeof items)[number] | null = null;
    let bestScore = -1;
    for (const item of items) {
      const sc = scoreCandidate(
        { name: item.name, artists: item.artists.map((a) => a.name).join(", ") },
        row.song,
        row.artist,
      );
      if (sc > bestScore) {
        bestScore = sc;
        best = item;
      }
    }
    // Require at least a title-ish and artist-ish hit; otherwise treat as a miss.
    if (best && bestScore >= 4) {
      result = {
        spotify_track_id: best.id,
        spotify_track_uri: best.uri,
        spotify_url: best.external_urls.spotify,
        track_name: best.name,
        artist_names: best.artists.map((a) => a.name).join(", "),
        album_name: best.album.name,
        artwork_url: best.album.images[0]?.url ?? null,
        duration_ms: best.duration_ms,
        matched: true,
      };
    }
    break;
  }

  spotifyCache[key] = result;
  if (++cacheDirty >= 25) saveCache();
  return result;
}

function fallbackTrack(row: Row, uniqueSuffix: string): EnrichedTrack {
  const q = encodeURIComponent(`${row.song} ${row.artist}`);
  return {
    spotify_track_id: `historical:${uniqueSuffix}`,
    spotify_track_uri: `historical:${uniqueSuffix}`,
    spotify_url: `https://open.spotify.com/search/${q}`,
    track_name: row.song,
    artist_names: row.artist,
    album_name: row.album,
    artwork_url: null,
    duration_ms: 0,
    matched: false,
  };
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

function votingCloseDate(roundNo: number): Date {
  const [a, b] = DATE_ANCHORS;
  const slope = (b.date.getTime() - a.date.getTime()) / (b.round - a.round);
  return new Date(a.date.getTime() + (roundNo - a.round) * slope);
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

async function resolveMembers(db: SupabaseClient) {
  const idByLabel = new Map<string, string>();

  for (const [label, member] of Object.entries(MEMBERS)) {
    if (!member.email) {
      throw new Error(
        `Missing email for "${label}". Set the HISTORY_*_EMAIL env vars (see script header).`,
      );
    }

    // Ensure an invite exists (handle_new_user reads it when the auth user is
    // created, and getGroupAnalytics treats "on the invite list" as active).
    const { error: inviteError } = await db.from("member_invites").upsert(
      {
        email: member.email,
        display_name: member.displayName,
        is_admin: member.isAdmin ?? false,
      },
      { onConflict: "email" },
    );
    if (inviteError) throw inviteError;

    if (member.create) {
      const { error: createError } = await db.auth.admin.createUser({
        email: member.email,
        email_confirm: true,
        user_metadata: { display_name: member.displayName },
      });
      // Ignore "already registered" so re-runs are safe.
      if (createError && !/already|registered|exists/i.test(createError.message)) {
        throw createError;
      }
    }

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("id, email")
      .eq("email", member.email)
      .maybeSingle<{ id: string; email: string }>();
    if (profileError) throw profileError;
    if (!profile) {
      throw new Error(
        `No profile for "${label}" (${member.email}). ` +
          (member.create
            ? "Auth user creation may have failed."
            : "They need to have signed in at least once."),
      );
    }
    idByLabel.set(label, profile.id);
  }

  return idByLabel;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.");
  }
  const db = createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (!existsSync(DATA_PATH)) {
    throw new Error(
      `No data file at ${DATA_PATH}. Copy scripts/history-data.example.json ` +
        `to scripts/history-data.json and populate it with your season data.`,
    );
  }
  const rows: Row[] = JSON.parse(readFileSync(DATA_PATH, "utf-8"));

  // Group rows by round number, preserving sheet order.
  const roundsMap = new Map<number, Row[]>();
  for (const row of rows) {
    const list = roundsMap.get(row.round) ?? [];
    list.push(row);
    roundsMap.set(row.round, list);
  }
  const roundNumbers = [...roundsMap.keys()]
    .filter((n) => !SKIP_ROUNDS.has(n))
    .sort((a, b) => a - b)
    .slice(0, LIMIT);

  console.log(
    `${DRY_RUN ? "[dry-run] " : ""}Importing ${roundNumbers.length} rounds ` +
      `(${rows.length} songs total). reset=${RESET}`,
  );

  const idByLabel = await resolveMembers(db);
  const adminId = idByLabel.get("Member1")!;
  console.log("Members resolved:", Object.fromEntries(idByLabel));

  if (RESET && !DRY_RUN) {
    const { error } = await db.from("rounds").delete().eq("is_historical", true);
    if (error) throw error;
    console.log("Deleted existing historical rounds.");
  }

  let matchedCount = 0;
  let missCount = 0;

  for (const roundNo of roundNumbers) {
    const songs = roundsMap.get(roundNo)!;
    const title = songs[0].title;

    // Per-round metadata.
    const perMember = new Map<string, Row[]>();
    for (const s of songs) {
      const list = perMember.get(s.submitter) ?? [];
      list.push(s);
      perMember.set(s.submitter, list);
    }
    const maxPerMember = Math.max(...[...perMember.values()].map((l) => l.length));
    const voters = perMember.size;
    const totalScore = songs.reduce((sum, s) => sum + (s.score ?? 0), 0);
    // If a round recorded no points at all, its scores are unknown, not zero.
    const roundUnscored = totalScore === 0;
    const budget = totalScore > 0 ? Math.min(100, Math.max(1, Math.round(totalScore / voters))) : 15;

    const votingCloses = votingCloseDate(roundNo);
    const submissionCloses = new Date(votingCloses.getTime() - 3 * DAY_MS);
    const submissionOpens = new Date(votingCloses.getTime() - 10 * DAY_MS);

    console.log(
      `R${roundNo} "${title}" — ${songs.length} songs, budget ${budget}, ` +
        `${maxPerMember}/member${roundUnscored ? " (no scores recorded)" : ""}`,
    );

    // Enrich all tracks first (so a dry-run still exercises Spotify matching).
    const enriched: Array<{ row: Row; track: EnrichedTrack }> = [];
    const usedTrackIds = new Set<string>();
    let posByMember = new Map<string, number>();
    for (const row of songs) {
      let track = await spotifySearch(row);
      if (track) matchedCount++;
      else missCount++;
      const pos = (posByMember.get(row.submitter) ?? 0) + 1;
      posByMember.set(row.submitter, pos);
      // Enforce unique (round, spotify_track_id): synthesize for collisions/misses.
      if (!track || usedTrackIds.has(track.spotify_track_id)) {
        track = fallbackTrack(row, `${roundNo}-${row.submitter}-${pos}`);
      }
      usedTrackIds.add(track.spotify_track_id);
      enriched.push({ row, track });
    }

    if (DRY_RUN) continue;

    // Insert the round.
    const { data: roundRow, error: roundError } = await db
      .from("rounds")
      .insert({
        title,
        prompt: title,
        status: "archived",
        is_historical: true,
        submission_opens_at: submissionOpens.toISOString(),
        submission_closes_at: submissionCloses.toISOString(),
        voting_closes_at: votingCloses.toISOString(),
        max_submissions_per_member: Math.min(20, Math.max(1, maxPerMember)),
        points_budget: budget,
        created_by: adminId,
      })
      .select("id")
      .single<{ id: string }>();
    if (roundError) throw roundError;

    // Insert submissions.
    posByMember = new Map<string, number>();
    const submissionRows = enriched.map(({ row, track }) => {
      const memberId = idByLabel.get(row.submitter);
      if (!memberId) throw new Error(`Unknown submitter "${row.submitter}".`);
      const pos = (posByMember.get(row.submitter) ?? 0) + 1;
      posByMember.set(row.submitter, pos);
      const nowIso = new Date().toISOString();
      return {
        round_id: roundRow.id,
        member_id: memberId,
        position: pos,
        spotify_track_id: track.spotify_track_id,
        spotify_track_uri: track.spotify_track_uri,
        spotify_url: track.spotify_url,
        track_name: track.track_name,
        artist_names: track.artist_names,
        album_name: track.album_name,
        artwork_url: track.artwork_url,
        duration_ms: track.duration_ms,
        confirmed_at: nowIso,
        // NULL when the round recorded no scores; otherwise the real total
        // (a genuine 0 is a real shut-out).
        historical_points: roundUnscored ? null : row.score ?? 0,
      };
    });

    const { error: subError } = await db.from("submissions").insert(submissionRows);
    if (subError) throw subError;
  }

  saveCache();
  console.log(
    `Done. Spotify matched ${matchedCount}, missed ${missCount} ` +
      `(${((matchedCount / (matchedCount + missCount || 1)) * 100).toFixed(1)}% matched).`,
  );
  if (DRY_RUN) console.log("[dry-run] No database writes were made.");
}

main().catch((error) => {
  saveCache();
  console.error(error);
  process.exit(1);
});
