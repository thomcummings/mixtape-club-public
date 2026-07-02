import { describe, expect, it } from "vitest";
import { computeGroupAnalytics, type AnalyticsSource } from "@/lib/analytics";
import type { Profile, Round } from "@/lib/domain";

function profile(id: string, display_name: string): Profile {
  return {
    id,
    email: `${id}@example.com`,
    display_name,
    is_admin: false,
    created_at: "2024-01-01T00:00:00.000Z",
  };
}

function round(id: string, votingClosesAt: string): Round {
  return {
    id,
    title: id,
    prompt: id,
    status: "archived",
    submission_opens_at: votingClosesAt,
    submission_closes_at: votingClosesAt,
    voting_closes_at: votingClosesAt,
    max_submissions_per_member: 3,
    points_budget: 15,
    playlist_order_seed: "seed",
    spotify_playlist_id: null,
    spotify_playlist_url: null,
    spotify_snapshot_id: null,
    last_playlist_synced_at: null,
    last_playlist_sync_error: null,
    is_historical: true,
    created_by: null,
    created_at: votingClosesAt,
    updated_at: votingClosesAt,
  };
}

type Sub = AnalyticsSource["submissions"][number];

function sub(
  id: string,
  round_id: string,
  member_id: string,
  historical_points: number | null,
  artist_names = "An Artist",
): Sub {
  return { id, round_id, member_id, artist_names, historical_points };
}

describe("computeGroupAnalytics historical points", () => {
  const alice = profile("alice", "Alice");
  const bob = profile("bob", "Bob");

  it("folds historical scores into received totals but not the flow/giver stats", () => {
    const source: AnalyticsSource = {
      profiles: [alice, bob],
      rounds: [round("r1", "2024-02-01T00:00:00.000Z")],
      submissions: [
        sub("s1", "r1", "alice", 7),
        sub("s2", "r1", "bob", 3),
        sub("s3", "r1", "bob", 0),
      ],
      ballots: [],
      allocations: [],
    };

    const result = computeGroupAnalytics(source);

    // Score-based views include the imported points.
    expect(result.totals.pointsCast).toBe(10);
    expect(result.totals.submissions).toBe(3);

    const crowdFavourite = result.superlatives.find(
      (s) => s.title === "Crowd favourite",
    );
    expect(crowdFavourite?.value).toBe("Alice");
    expect(crowdFavourite?.detail).toContain("7");

    // A genuine in-round shut-out (0) counts toward "hardest to please".
    const hardest = result.superlatives.find(
      (s) => s.title === "Hardest to please",
    );
    expect(hardest?.value).toBe("Bob");

    // Giver-based views stay empty: historical rounds have no ballots.
    expect(result.flowMax).toBe(0);
    expect(result.flow.every((cell) => cell.points === 0)).toBe(true);
    expect(result.superlatives.some((s) => s.title === "Most generous")).toBe(
      false,
    );
    expect(result.superlatives.some((s) => s.title === "Biggest supporter")).toBe(
      false,
    );
  });

  it("treats NULL historical points as no recorded score (no phantom shut-out)", () => {
    const source: AnalyticsSource = {
      profiles: [alice, bob],
      rounds: [round("r1", "2024-02-01T00:00:00.000Z")],
      submissions: [
        sub("s1", "r1", "alice", null),
        sub("s2", "r1", "bob", null),
      ],
      ballots: [],
      allocations: [],
    };

    const result = computeGroupAnalytics(source);

    expect(result.totals.pointsCast).toBe(0);
    // NULL scores land in the 0 bucket for the distribution but must not be
    // reported as deliberate shut-outs.
    expect(
      result.superlatives.some((s) => s.title === "Hardest to please"),
    ).toBe(false);
  });
});
