"use client";

import { Plus, Search } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/button";
import { Input } from "@/components/forms";
import { SectionHeading } from "@/components/ui/card";
import { TapeLoader } from "@/components/ui/tape-loader";
import { saveDraftSubmission } from "@/lib/actions/round";
import { formatDuration } from "@/lib/domain";

type SpotifyTrack = {
  id: string;
  uri: string;
  spotify_url: string;
  track_name: string;
  artist_names: string;
  album_name: string;
  artwork_url: string | null;
  duration_ms: number;
};

export function TrackSearch({
  roundId,
  existingArtistNames,
  existingTrackIds,
  ownSubmissionCount,
  submissionLimit,
}: {
  roundId: string;
  existingArtistNames: string[];
  existingTrackIds: string[];
  ownSubmissionCount: number;
  submissionLimit: number;
}) {
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<SpotifyTrack[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, startSearch] = useTransition();
  const [isSaving, startSave] = useTransition();
  const remainingSlots = Math.max(0, submissionLimit - ownSubmissionCount);
  const existingTrackSet = new Set(existingTrackIds);
  const knownArtistSet = new Set(existingArtistNames.map(normalizeArtist));

  function runSearch() {
    setError(null);
    startSearch(async () => {
      const response = await fetch(
        `/api/spotify/search?q=${encodeURIComponent(query)}`,
      );
      const payload = (await response.json()) as {
        tracks?: SpotifyTrack[];
        error?: string;
      };

      if (!response.ok) {
        setTracks([]);
        setError(payload.error ?? "Spotify search failed.");
        return;
      }

      setTracks(payload.tracks ?? []);
    });
  }

  function addTrack(track: SpotifyTrack, duplicateArtists: string[]) {
    setError(null);

    if (existingTrackSet.has(track.id)) {
      setError("That track is already in this round.");
      return;
    }

    if (remainingSlots <= 0) {
      setError("Submission limit reached.");
      return;
    }

    if (
      duplicateArtists.length > 0 &&
      !window.confirm(
        `Someone has already submitted or selected a track from ${duplicateArtists.join(
          ", ",
        )}. Are you sure you want to add it?`,
      )
    ) {
      return;
    }

    const formData = new FormData();
    formData.set("round_id", roundId);
    formData.set("track", JSON.stringify(serializeTrack(track)));

    startSave(async () => {
      const result = await saveDraftSubmission(formData);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div>
      <SectionHeading eyebrow="Side A" title="Submit tracks" />
      <p className="mt-1 text-sm text-muted">
        Tracks are saved to your list as you add them. Confirm when you are happy.
        You have {remainingSlots} slot{remainingSlots === 1 ? "" : "s"} left.
      </p>
      <div className="mt-4 flex gap-2">
        <Input
          aria-label="Spotify search"
          className="flex-1"
          placeholder="Search Spotify tracks"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              runSearch();
            }
          }}
        />
        <Button
          type="button"
          onClick={runSearch}
          disabled={query.trim().length < 2 || isSearching}
          title="Search Spotify"
        >
          {isSearching ? (
            <TapeLoader size={22} className="text-white" />
          ) : (
            <>
              <Search className="size-4" aria-hidden="true" />
              Search
            </>
          )}
        </Button>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 grid gap-2">
        {tracks.map((track) => {
          const isExisting = existingTrackSet.has(track.id);
          const limitReached = remainingSlots <= 0;
          const duplicateArtists = splitArtists(track.artist_names).filter(
            (artist) => knownArtistSet.has(normalizeArtist(artist)),
          );

          return (
            <article
              key={track.id}
              className="flex min-w-0 items-center gap-3 rounded-lg border border-line-soft bg-surface-raised p-2 transition hover:border-line"
            >
              <TrackArtwork track={track} />
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="truncate font-medium">{track.track_name}</p>
                <p className="truncate text-sm text-muted">
                  {track.artist_names} · {track.album_name} ·{" "}
                  {formatDuration(track.duration_ms)}
                </p>
                {isExisting ? (
                  <p className="mt-1 text-xs text-danger">
                    This track is already in the round.
                  </p>
                ) : duplicateArtists.length > 0 ? (
                  <p className="mt-1 text-xs text-accent-3">
                    Artist already appears in this round.
                  </p>
                ) : null}
              </div>
              <Button
                size="icon"
                className="shrink-0"
                disabled={isExisting || limitReached || isSaving}
                onClick={() => addTrack(track, duplicateArtists)}
                title={
                  isExisting
                    ? "Track already in the round"
                    : limitReached
                      ? "Submission limit reached"
                      : "Add to your list"
                }
                type="button"
                variant="secondary"
              >
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function splitArtists(artistNames: string) {
  return artistNames
    .split(",")
    .map((artist) => artist.trim())
    .filter(Boolean);
}

function normalizeArtist(artistName: string) {
  return artistName.trim().toLowerCase();
}

function serializeTrack(track: SpotifyTrack) {
  return {
    spotify_track_id: track.id,
    spotify_track_uri: track.uri,
    spotify_url: track.spotify_url,
    track_name: track.track_name,
    artist_names: track.artist_names,
    album_name: track.album_name,
    artwork_url: track.artwork_url,
    duration_ms: track.duration_ms,
  };
}

function TrackArtwork({ track }: { track: SpotifyTrack }) {
  if (!track.artwork_url) {
    return (
      <div className="grid size-14 shrink-0 place-items-center rounded-md bg-surface-overlay text-xs text-muted">
        No art
      </div>
    );
  }

  return (
    // Spotify artwork comes from several CDN hostnames, so a raw <img> avoids
    // next/image's host allowlist. Lazy-load and fixed dimensions defer
    // offscreen search results and prevent layout shift.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      className="size-14 shrink-0 rounded-md object-cover"
      decoding="async"
      height={56}
      loading="lazy"
      src={track.artwork_url}
      width={56}
    />
  );
}
