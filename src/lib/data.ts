import "server-only";

import { cache } from "react";
import { after } from "next/server";
import { unstable_cache, unstable_noStore as noStore } from "next/cache";
import { createAdminClient, hasAdminClientEnv } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type {
  AllocationWithVoter,
  Ballot,
  EmailEvent,
  LeaderboardRow,
  MemberInvite,
  Profile,
  Round,
  RoundStatus,
  SpotifyConnection,
  Submission,
  SubmissionWithSubmitter,
  TrackResult,
  VoteAllocation,
} from "@/lib/domain";
import { logger } from "@/lib/logger";
import {
  automaticNextStatus,
  deriveDisplayStatus,
  haveAllEligibleMembersVoted,
  haveAllMembersSubmitted,
} from "@/lib/round-logic";
import { syncRoundPlaylist } from "@/lib/spotify";
import {
  computeGroupAnalytics,
  type AnalyticsSource,
  type GroupAnalytics,
} from "@/lib/analytics";

/** Placeholder used to hide submitter identity in pre-reveal payloads. */
const REDACTED_MEMBER_ID = "redacted";

async function getDb() {
  if (hasAdminClientEnv()) return createAdminClient();
  return createClient();
}

/**
 * Supabase/PostgREST returns at most 1000 rows per request. Season-wide reads
 * (every submission or vote across all revealed rounds) can exceed that once the
 * club has real history, and a truncated fetch would silently drop rows from the
 * leaderboard and analytics. Page through the whole result set with explicit
 * ranges instead. `makeQuery` must apply `.range(from, to)` to the query.
 */
const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  makeQuery: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await makeQuery(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

async function runAdvanceRoundStatuses() {
  if (!hasAdminClientEnv()) return;

  const db = createAdminClient();
  const now = new Date();
  const { data: profiles, error: profilesError } = await db
    .from("profiles")
    .select("id")
    .returns<Array<Pick<Profile, "id">>>();
  if (profilesError) throw profilesError;

  const activeMemberIds = (profiles ?? []).map((profile) => profile.id);

  const { data: rounds } = await db
    .from("rounds")
    .select("*")
    .in("status", ["submissions_open", "listening_voting"])
    .returns<Round[]>();

  await Promise.all(
    (rounds ?? []).map((round) => advanceRound(db, round, activeMemberIds, now)),
  );
}

/**
 * Persist any pending round transitions (status updates and, when submissions
 * close, the Spotify playlist sync). This is a write path: it is invoked by the
 * server actions that can trigger early completion, by the cron job, and in the
 * background via {@link scheduleRoundAdvancement} after a read observes that a
 * deadline has lapsed. The `cache()` wrapper keeps it to a single run per
 * request when several callers ask for it.
 */
export const advanceRoundStatuses = cache(runAdvanceRoundStatuses);

/**
 * When a read has already projected a round past one of its deadlines (via
 * {@link deriveDisplayStatus}) but the database has not caught up yet, kick off
 * the real advancement after the response is sent. The user gets an instant,
 * correctly-phased page; the status write and playlist sync happen off the
 * critical path. The status guard inside {@link advanceRound} makes the
 * background run safe to attempt concurrently.
 */
function scheduleRoundAdvancement(
  rounds: Array<
    Pick<Round, "status" | "submission_closes_at" | "voting_closes_at">
  >,
  now: Date,
) {
  if (!hasAdminClientEnv()) return;
  const hasPendingTransition = rounds.some(
    (round) => deriveDisplayStatus(round, now) !== round.status,
  );
  if (!hasPendingTransition) return;

  try {
    after(() => runAdvanceRoundStatuses());
  } catch {
    // `after` is only available inside a request scope. If we are somewhere it
    // is not (e.g. a one-off script), skip the background sync rather than
    // failing the read; the cron job remains the backstop.
  }
}

async function advanceRound(
  db: ReturnType<typeof createAdminClient>,
  round: Round,
  activeMemberIds: string[],
  now: Date,
) {
  const nextStatus = await computeNextStatus(db, round, activeMemberIds, now);
  if (nextStatus === round.status) return;

  if (round.status === "submissions_open" && nextStatus === "listening_voting") {
    try {
      await syncRoundPlaylist({ round, advanceToVoting: true });
      return;
    } catch (error) {
      // Keep the round moving even if Spotify is not connected or fails, but
      // surface the failure so it is debuggable (the sync error is also
      // persisted on the round by syncRoundPlaylist).
      logger.error("Playlist sync failed during round advancement", {
        roundId: round.id,
        error,
      });
    }
  }

  // Guard on the current status so concurrent requests cannot double-advance:
  // only the request that still sees the expected status wins.
  const { error } = await db
    .from("rounds")
    .update({ status: nextStatus })
    .eq("id", round.id)
    .eq("status", round.status);

  if (error) {
    logger.error("Failed to advance round status", {
      roundId: round.id,
      from: round.status,
      to: nextStatus,
      error,
    });
  }
}

async function computeNextStatus(
  db: ReturnType<typeof createAdminClient>,
  round: Round,
  activeMemberIds: string[],
  now: Date,
): Promise<RoundStatus> {
  if (round.status === "submissions_open") {
    const { data: submissions, error } = await db
      .from("submissions")
      .select("member_id")
      .eq("round_id", round.id)
      .not("confirmed_at", "is", null)
      .returns<Array<Pick<Submission, "member_id">>>();
    if (error) throw error;

    const allSubmitted = haveAllMembersSubmitted(
      activeMemberIds,
      (submissions ?? []).map((row) => row.member_id),
      round.max_submissions_per_member,
    );
    return automaticNextStatus(round, { now, allSubmitted, allVoted: false });
  }

  if (round.status === "listening_voting") {
    const [
      { data: submissions, error: submissionsError },
      { data: ballots, error: ballotsError },
    ] = await Promise.all([
      db
        .from("submissions")
        .select("member_id")
        .eq("round_id", round.id)
        .not("confirmed_at", "is", null)
        .returns<Array<Pick<Submission, "member_id">>>(),
      db
        .from("ballots")
        .select("member_id, submitted_at")
        .eq("round_id", round.id)
        .not("submitted_at", "is", null)
        .returns<Array<Pick<Ballot, "member_id" | "submitted_at">>>(),
    ]);
    if (submissionsError) throw submissionsError;
    if (ballotsError) throw ballotsError;

    const allVoted = haveAllEligibleMembersVoted(
      activeMemberIds,
      (submissions ?? []).map((row) => row.member_id),
      (ballots ?? []).map((row) => row.member_id),
    );
    return automaticNextStatus(round, { now, allSubmitted: false, allVoted });
  }

  return round.status;
}

function sortRoundsForQueue(rounds: Round[]) {
  const rank: Record<RoundStatus, number> = {
    submissions_open: 0,
    listening_voting: 1,
    queued: 2,
    draft: 3,
    revealed: 4,
    archived: 5,
  };

  return [...rounds].sort((a, b) => {
    const rankDiff = rank[a.status] - rank[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (a.status === "queued" && b.status === "queued") {
      return (
        new Date(a.submission_opens_at).getTime() -
        new Date(b.submission_opens_at).getTime()
      );
    }
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  });
}

/** Cache tag for the member roster; see {@link getProfiles}. */
export const PROFILES_CACHE_TAG = "profiles";

// The member roster is small and changes rarely (a member is added or an admin
// edits a display name / role), yet it is read on nearly every page through the
// leaderboard, results, and admin views. Cache it across requests on the
// cookie-free admin path and invalidate it from the mutating actions. The short
// TTL bounds staleness for new sign-ups, which are created by a database
// trigger with no server action to revalidate from. `unstable_cache` forbids
// reading cookies inside the cached scope, hence the admin-client-only path.
const getProfilesCached = unstable_cache(
  async () => {
    const { data, error } = await createAdminClient()
      .from("profiles")
      .select("*")
      .order("display_name", { ascending: true })
      .returns<Profile[]>();

    if (error) throw error;
    return data ?? [];
  },
  ["profiles-roster"],
  { tags: [PROFILES_CACHE_TAG], revalidate: 60 },
);

export async function getProfiles() {
  if (hasAdminClientEnv()) return getProfilesCached();

  noStore();
  const db = await getDb();
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .order("display_name", { ascending: true })
    .returns<Profile[]>();

  if (error) throw error;
  return data ?? [];
}

export const getCachedProfiles = cache(getProfiles);

export async function getMemberInvites() {
  noStore();
  const db = await getDb();
  const { data, error } = await db
    .from("member_invites")
    .select("*")
    .order("created_at", { ascending: true })
    .returns<MemberInvite[]>();

  if (error) throw error;
  return data ?? [];
}

export const getCachedMemberInvites = cache(getMemberInvites);

export async function getRounds() {
  noStore();
  const db = await getDb();
  const { data, error } = await db
    .from("rounds")
    .select("*")
    .order("submission_opens_at", { ascending: false })
    .returns<Round[]>();

  if (error) throw error;

  const now = new Date();
  const rounds = data ?? [];
  scheduleRoundAdvancement(rounds, now);
  // Project deadline-based transitions onto the rows we return so the UI
  // reflects the current phase immediately, without blocking the read on a
  // status write or a Spotify sync.
  const projected = rounds.map((round) => ({
    ...round,
    status: deriveDisplayStatus(round, now),
  }));
  return sortRoundsForQueue(projected);
}

export const getCachedRounds = cache(getRounds);

function findActiveRound(rounds: Round[]) {
  return (
    rounds.find((round) =>
      ["submissions_open", "listening_voting"].includes(
        round.status,
      ),
    ) ??
    rounds.find((round) => round.status === "queued") ??
    rounds.find((round) => round.status === "draft") ??
    rounds.find((round) => round.status === "revealed") ??
    rounds[0] ??
    null
  );
}

export async function getActiveRound() {
  return findActiveRound(await getCachedRounds());
}

export async function getRound(roundId: string) {
  noStore();
  const db = await getDb();
  const { data, error } = await db
    .from("rounds")
    .select("*")
    .eq("id", roundId)
    .maybeSingle<Round>();

  if (error) throw error;
  if (!data) return data;

  const now = new Date();
  scheduleRoundAdvancement([data], now);
  return { ...data, status: deriveDisplayStatus(data, now) };
}

export const getCachedRound = cache(getRound);

export async function getSubmissions(roundId: string) {
  noStore();
  const db = await getDb();
  const { data, error } = await db
    .from("submissions")
    .select("*")
    .eq("round_id", roundId)
    .not("confirmed_at", "is", null)
    .order("playlist_position", { ascending: true, nullsFirst: false })
    .order("position", { ascending: true })
    .returns<Submission[]>();

  if (error) throw error;
  return data ?? [];
}

export const getCachedSubmissions = cache(getSubmissions);

export async function getOwnSubmissions(roundId: string, memberId: string) {
  const db = await getDb();
  const { data, error } = await db
    .from("submissions")
    .select("*")
    .eq("round_id", roundId)
    .eq("member_id", memberId)
    .order("position", { ascending: true })
    .returns<Submission[]>();

  if (error) throw error;
  return data ?? [];
}

export const getCachedOwnSubmissions = cache(getOwnSubmissions);

export async function getBallot(roundId: string, memberId: string) {
  const db = await getDb();
  const { data, error } = await db
    .from("ballots")
    .select("*")
    .eq("round_id", roundId)
    .eq("member_id", memberId)
    .maybeSingle<Ballot>();

  if (error) throw error;
  return data;
}

export const getCachedBallot = cache(getBallot);

export async function getBallotAllocations(ballotId: string) {
  const db = await getDb();
  const { data, error } = await db
    .from("vote_allocations")
    .select("*")
    .eq("ballot_id", ballotId)
    .returns<VoteAllocation[]>();

  if (error) throw error;
  return data ?? [];
}

export const getCachedBallotAllocations = cache(getBallotAllocations);

export async function getRoundResults(roundId: string) {
  const [profiles, submissions] = await Promise.all([
    getCachedProfiles(),
    getCachedSubmissions(roundId),
  ]);
  const db = await getDb();

  const { data: ballots, error: ballotError } = await db
    .from("ballots")
    .select("*")
    .eq("round_id", roundId)
    .returns<Ballot[]>();
  if (ballotError) throw ballotError;

  const ballotIds = (ballots ?? []).map((ballot) => ballot.id);
  const { data: allocations, error: allocationError } = ballotIds.length
    ? await db
        .from("vote_allocations")
        .select("*")
        .in("ballot_id", ballotIds)
        .returns<VoteAllocation[]>()
    : { data: [], error: null };
  if (allocationError) throw allocationError;

  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const ballotById = new Map((ballots ?? []).map((ballot) => [ballot.id, ballot]));

  const allocationsBySubmission = new Map<string, AllocationWithVoter[]>();
  for (const allocation of allocations ?? []) {
    const ballot = ballotById.get(allocation.ballot_id);
    const row: AllocationWithVoter = {
      ...allocation,
      ballot_member_id: ballot?.member_id ?? "",
      voter: ballot ? profileById.get(ballot.member_id) ?? null : null,
    };
    const existing = allocationsBySubmission.get(allocation.submission_id) ?? [];
    existing.push(row);
    allocationsBySubmission.set(allocation.submission_id, existing);
  }

  return submissions
    .map<TrackResult>((submission) => {
      const rowAllocations = allocationsBySubmission.get(submission.id) ?? [];
      return {
        ...submission,
        submitter: profileById.get(submission.member_id) ?? null,
        // Historical (imported) rounds have no allocations; their total lives on
        // the submission. Live rounds leave historical_points NULL and score
        // entirely through allocations.
        total_points:
          rowAllocations.reduce((sum, row) => sum + row.points, 0) +
          (submission.historical_points ?? 0),
        allocations: rowAllocations.sort((a, b) => b.points - a.points),
      };
    })
    .sort((a, b) => b.total_points - a.total_points);
}

export const getCachedRoundResults = cache(getRoundResults);

export async function getSeasonLeaderboard() {
  noStore();
  const [rounds, profiles] = await Promise.all([
    getCachedRounds(),
    getCachedProfiles(),
  ]);
  const revealedRounds = rounds.filter((round) =>
    ["revealed", "archived"].includes(round.status),
  );
  const roundIds = revealedRounds.map((round) => round.id);
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const totals = new Map<string, { points: number; rounds: Set<string> }>();

  if (roundIds.length === 0) {
    return [];
  }

  const db = await getDb();
  const submissionRows = await fetchAllRows<
    Pick<Submission, "id" | "round_id" | "member_id" | "historical_points">
  >((from, to) =>
    db
      .from("submissions")
      .select("id, round_id, member_id, historical_points")
      .in("round_id", roundIds)
      .not("confirmed_at", "is", null)
      .range(from, to)
      .returns<
        Array<Pick<Submission, "id" | "round_id" | "member_id" | "historical_points">>
      >(),
  );

  const submissionById = new Map(
    submissionRows.map((submission) => [submission.id, submission]),
  );

  for (const submission of submissionRows) {
    const current = totals.get(submission.member_id) ?? {
      points: 0,
      rounds: new Set<string>(),
    };
    // Imported historical rounds carry their score on the submission (no ballots
    // exist), so fold it into the season total alongside the allocation points.
    current.points += submission.historical_points ?? 0;
    current.rounds.add(submission.round_id);
    totals.set(submission.member_id, current);
  }

  // Fetch allocations via the round's ballots rather than an enormous
  // submission_id IN(...) list (which would blow the URL length once there are
  // thousands of submissions). Historical rounds have no ballots, so this is
  // naturally empty for them.
  const ballotRows = await fetchAllRows<Pick<Ballot, "id">>((from, to) =>
    db
      .from("ballots")
      .select("id")
      .in("round_id", roundIds)
      .range(from, to)
      .returns<Array<Pick<Ballot, "id">>>(),
  );
  const ballotIds = ballotRows.map((ballot) => ballot.id);
  const allocations = ballotIds.length
    ? await fetchAllRows<Pick<VoteAllocation, "submission_id" | "points">>(
        (from, to) =>
          db
            .from("vote_allocations")
            .select("submission_id, points")
            .in("ballot_id", ballotIds)
            .range(from, to)
            .returns<Array<Pick<VoteAllocation, "submission_id" | "points">>>(),
      )
    : [];

  for (const allocation of allocations ?? []) {
    const submission = submissionById.get(allocation.submission_id);
    if (!submission) continue;

    const current = totals.get(submission.member_id) ?? {
      points: 0,
      rounds: new Set<string>(),
    };
    current.points += allocation.points;
    current.rounds.add(submission.round_id);
    totals.set(submission.member_id, current);
  }

  return [...totals.entries()]
    .map<LeaderboardRow | null>(([memberId, value]) => {
      const profile = profileById.get(memberId);
      if (!profile) return null;
      return {
        profile,
        total_points: value.points,
        rounds_entered: value.rounds.size,
      };
    })
    .filter((row): row is LeaderboardRow => Boolean(row))
    .sort((a, b) => b.total_points - a.total_points);
}

export const getCachedSeasonLeaderboard = cache(getSeasonLeaderboard);

export async function getGroupAnalytics(): Promise<GroupAnalytics> {
  noStore();
  const [rounds, profiles, invites] = await Promise.all([
    getCachedRounds(),
    getCachedProfiles(),
    getCachedMemberInvites(),
  ]);

  // A member who was removed from the group (their invite was deleted) keeps
  // their profile and historical submissions/votes — deleteInvite only touches
  // member_invites. Treat "still on the invite list" as "still in the group" so
  // removed members don't appear anywhere in the analytics.
  const invitedEmails = new Set(
    invites.map((invite) => invite.email.toLowerCase()),
  );
  const activeProfiles = profiles.filter((profile) =>
    invitedEmails.has(profile.email.toLowerCase()),
  );

  const revealedRounds = rounds.filter((round) =>
    ["revealed", "archived"].includes(round.status),
  );
  const roundIds = revealedRounds.map((round) => round.id);

  const base: Pick<AnalyticsSource, "profiles" | "rounds"> = {
    profiles: activeProfiles,
    rounds: revealedRounds,
  };

  if (roundIds.length === 0) {
    return computeGroupAnalytics({
      ...base,
      submissions: [],
      ballots: [],
      allocations: [],
    });
  }

  const db = await getDb();
  const [submissions, ballots] = await Promise.all([
    fetchAllRows<
      Pick<
        Submission,
        "id" | "round_id" | "member_id" | "artist_names" | "historical_points"
      >
    >((from, to) =>
      db
        .from("submissions")
        .select("id, round_id, member_id, artist_names, historical_points")
        .in("round_id", roundIds)
        .not("confirmed_at", "is", null)
        .range(from, to)
        .returns<
          Array<
            Pick<
              Submission,
              "id" | "round_id" | "member_id" | "artist_names" | "historical_points"
            >
          >
        >(),
    ),
    fetchAllRows<Pick<Ballot, "id" | "round_id" | "member_id">>((from, to) =>
      db
        .from("ballots")
        .select("id, round_id, member_id")
        .in("round_id", roundIds)
        .range(from, to)
        .returns<Array<Pick<Ballot, "id" | "round_id" | "member_id">>>(),
    ),
  ]);

  const ballotIds = ballots.map((ballot) => ballot.id);
  const allocations = ballotIds.length
    ? await fetchAllRows<
        Pick<VoteAllocation, "ballot_id" | "submission_id" | "points">
      >((from, to) =>
        db
          .from("vote_allocations")
          .select("ballot_id, submission_id, points")
          .in("ballot_id", ballotIds)
          .range(from, to)
          .returns<
            Array<Pick<VoteAllocation, "ballot_id" | "submission_id" | "points">>
          >(),
      )
    : [];

  return computeGroupAnalytics({
    ...base,
    submissions,
    ballots,
    allocations,
  });
}

export const getCachedGroupAnalytics = cache(getGroupAnalytics);

export async function getDashboardData(profile: Profile) {
  const [rounds, leaderboard] = await Promise.all([
    getCachedRounds(),
    getCachedSeasonLeaderboard(),
  ]);
  const activeRound = findActiveRound(rounds);

  if (!activeRound) {
    return {
      activeRound: null,
      ownSubmissions: [],
      ballot: null,
      leaderboard,
      rounds,
    };
  }

  const [ownSubmissions, ballot] = await Promise.all([
    getCachedOwnSubmissions(activeRound.id, profile.id),
    getCachedBallot(activeRound.id, profile.id),
  ]);

  return {
    activeRound,
    ownSubmissions,
    ballot,
    leaderboard,
    rounds,
  };
}

export async function getRoundPageData(roundId: string, profile: Profile) {
  const round = await getCachedRound(roundId);
  if (!round) return null;

  const [ownSubmissions, ballot, submissions, results] = await Promise.all([
    getCachedOwnSubmissions(round.id, profile.id),
    getCachedBallot(round.id, profile.id),
    getCachedSubmissions(round.id),
    ["revealed", "archived"].includes(round.status)
      ? getCachedRoundResults(round.id)
      : Promise.resolve([] as TrackResult[]),
  ]);

  const allocations = ballot ? await getCachedBallotAllocations(ballot.id) : [];
  // Hide who submitted what until the round is revealed. The voting UI still
  // needs to recognize the viewer's own tracks (to disable them), so keep the
  // viewer's own member_id and redact everyone else's.
  const isRevealed = ["revealed", "archived"].includes(round.status);
  const visibleSubmissions: SubmissionWithSubmitter[] = submissions.map((row) => ({
    ...row,
    member_id:
      isRevealed || row.member_id === profile.id
        ? row.member_id
        : REDACTED_MEMBER_ID,
    submitter: null,
  }));

  return {
    round,
    ownSubmissions,
    ballot,
    allocations,
    visibleSubmissions,
    results,
  };
}

export async function getAdminData() {
  const db = await getDb();
  const [
    rounds,
    profiles,
    invites,
    { data: spotifyConnection },
    { data: emailEvents },
  ] = await Promise.all([
    getCachedRounds(),
    getCachedProfiles(),
    getCachedMemberInvites(),
    db
      .from("spotify_connections")
      .select(
        "id, connected_by, spotify_user_id, display_name, scopes, is_active, connected_at, updated_at, token_expires_at",
      )
      .eq("is_active", true)
      .maybeSingle<SpotifyConnection>(),
    db
      .from("email_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<EmailEvent[]>(),
  ]);

  return {
    rounds,
    profiles,
    invites,
    spotifyConnection: spotifyConnection ?? null,
    emailEvents: emailEvents ?? [],
  };
}
