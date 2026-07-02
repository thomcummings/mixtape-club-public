import type { Ballot, Profile, Round, Submission, VoteAllocation } from "@/lib/domain";

// Stable palette mapped onto members in a deterministic order. The club is small
// (a handful of people), so cycling the three accent tokens is plenty.
export const MEMBER_COLORS = [
  "var(--accent)",
  "var(--accent-2)",
  "var(--accent-3)",
  "var(--danger)",
] as const;

export type AnalyticsMember = {
  id: string;
  name: string;
  color: string;
};

export type FlowCell = {
  giverId: string;
  receiverId: string;
  points: number;
};

// Recharts wants each datum keyed directly by series id, so member ids become
// dynamic numeric keys alongside the fixed label fields.
export type TimelineDatum = {
  key: string;
  label: string;
  fullLabel: string;
} & Record<string, number | string>;

export type DistributionDatum = {
  points: number;
  label: string;
} & Record<string, number | string>;

export type ArtistCount = {
  artist: string;
  count: number;
  topMemberId: string | null;
};

export type Superlative = {
  title: string;
  value: string;
  detail: string;
  color: string;
};

export type GroupAnalytics = {
  members: AnalyticsMember[];
  hasData: boolean;
  totals: {
    rounds: number;
    submissions: number;
    pointsCast: number;
  };
  flow: FlowCell[];
  flowMax: number;
  byRound: TimelineDatum[];
  byMonth: TimelineDatum[];
  distribution: DistributionDatum[];
  topArtists: ArtistCount[];
  superlatives: Superlative[];
};

export type AnalyticsSource = {
  profiles: Profile[];
  rounds: Round[];
  submissions: Array<
    Pick<
      Submission,
      "id" | "round_id" | "member_id" | "artist_names" | "historical_points"
    >
  >;
  ballots: Array<Pick<Ballot, "id" | "round_id" | "member_id">>;
  allocations: Array<Pick<VoteAllocation, "ballot_id" | "submission_id" | "points">>;
};

function roundDate(round: Round) {
  return round.voting_closes_at ?? round.submission_closes_at ?? round.created_at;
}

// artist_names is built as `artists.map((a) => a.name).join(", ")` (see
// src/lib/spotify.ts), so the separator is a comma. We deliberately do NOT split
// on "&"/"x"/"feat" — those live inside single artist names (e.g.
// "Simon & Garfunkel") and splitting them would invent artists.
export function splitArtists(artistNames: string): string[] {
  return artistNames
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "2-digit",
  }).format(date);
}

export function computeGroupAnalytics(source: AnalyticsSource): GroupAnalytics {
  const { profiles, rounds } = source;

  const members: AnalyticsMember[] = [...profiles]
    .sort((a, b) => a.display_name.localeCompare(b.display_name))
    .map((profile, index) => ({
      id: profile.id,
      name: profile.display_name,
      color: MEMBER_COLORS[index % MEMBER_COLORS.length],
    }));

  // `profiles` is the set of current members; restrict every input to them so a
  // removed member's leftover submissions/votes can't leak into a total, line,
  // bar, or superlative (not just the flow matrix).
  const activeIds = new Set(members.map((member) => member.id));
  const submissions = source.submissions.filter((s) => activeIds.has(s.member_id));
  const ballots = source.ballots.filter((b) => activeIds.has(b.member_id));
  const ballotIdSet = new Set(ballots.map((b) => b.id));
  const submissionIdSet = new Set(submissions.map((s) => s.id));
  const allocations = source.allocations.filter(
    (a) => ballotIdSet.has(a.ballot_id) && submissionIdSet.has(a.submission_id),
  );

  const sortedRounds = [...rounds].sort(
    (a, b) => new Date(roundDate(a)).getTime() - new Date(roundDate(b)).getTime(),
  );

  const submissionById = new Map(submissions.map((s) => [s.id, s]));
  const ballotById = new Map(ballots.map((b) => [b.id, b]));

  // ---- Points flow: giver (ballot owner) -> receiver (submission owner) ----
  // Flow and "given" totals are intentionally allocation-only. Imported
  // historical rounds have no ballots, so they never surface in the flow matrix
  // or the giver-based superlatives ("most generous", "biggest supporter") —
  // those only reflect properly tracked voting.
  const flowTotals = new Map<string, number>();
  const givenTotals = new Map<string, number>();

  // ---- Per-submission point totals (allocations plus any imported historical
  //      score). These drive the distribution, timeline, received totals, and
  //      the overall points figure. ----
  const submissionPoints = new Map<string, number>();
  for (const submission of submissions) {
    submissionPoints.set(submission.id, submission.historical_points ?? 0);
  }

  for (const allocation of allocations) {
    const submission = submissionById.get(allocation.submission_id);
    const ballot = ballotById.get(allocation.ballot_id);
    if (!submission || !ballot) continue;

    const giverId = ballot.member_id;

    flowTotals.set(
      `${giverId}:${submission.member_id}`,
      (flowTotals.get(`${giverId}:${submission.member_id}`) ?? 0) + allocation.points,
    );
    givenTotals.set(giverId, (givenTotals.get(giverId) ?? 0) + allocation.points);
    submissionPoints.set(
      submission.id,
      (submissionPoints.get(submission.id) ?? 0) + allocation.points,
    );
  }

  // A round has "score data" if any of its songs carries a recorded score
  // (a non-null historical_points) or received at least one allocation. Imported
  // rounds whose scores were never recorded (all historical_points NULL, no
  // ballots) have none, so their songs must not be counted as deliberate
  // shut-outs in the distribution / "hardest to please" — a genuine 0, whether a
  // recorded historical 0 or a live song that got no votes, still counts.
  const roundHasScore = new Set<string>();
  for (const submission of submissions) {
    if (submission.historical_points !== null) roundHasScore.add(submission.round_id);
  }
  for (const allocation of allocations) {
    const submission = submissionById.get(allocation.submission_id);
    if (submission) roundHasScore.add(submission.round_id);
  }

  // Received totals and the headline points figure derive from per-submission
  // totals, so imported historical scores count toward "crowd favourite" and the
  // points-cast tile even though they were never cast through a ballot.
  const receivedTotals = new Map<string, number>();
  let pointsCast = 0;
  for (const submission of submissions) {
    const points = submissionPoints.get(submission.id) ?? 0;
    pointsCast += points;
    receivedTotals.set(
      submission.member_id,
      (receivedTotals.get(submission.member_id) ?? 0) + points,
    );
  }

  const flow: FlowCell[] = [];
  let flowMax = 0;
  for (const giver of members) {
    for (const receiver of members) {
      const points =
        giver.id === receiver.id
          ? 0
          : flowTotals.get(`${giver.id}:${receiver.id}`) ?? 0;
      if (points > flowMax) flowMax = points;
      flow.push({ giverId: giver.id, receiverId: receiver.id, points });
    }
  }

  // ---- Points received per member, per round (timeline + monthly) ----
  const subsByRound = new Map<string, string[]>();
  for (const submission of submissions) {
    const list = subsByRound.get(submission.round_id) ?? [];
    list.push(submission.id);
    subsByRound.set(submission.round_id, list);
  }

  const byRound: TimelineDatum[] = [];
  const monthBuckets = new Map<string, { date: Date; totals: Map<string, number> }>();

  sortedRounds.forEach((round, index) => {
    const perMember = new Map<string, number>();
    for (const submissionId of subsByRound.get(round.id) ?? []) {
      const submission = submissionById.get(submissionId);
      if (!submission) continue;
      perMember.set(
        submission.member_id,
        (perMember.get(submission.member_id) ?? 0) +
          (submissionPoints.get(submissionId) ?? 0),
      );
    }

    const datum: TimelineDatum = {
      key: round.id,
      label: `R${index + 1}`,
      fullLabel: round.title,
    };
    for (const member of members) datum[member.id] = perMember.get(member.id) ?? 0;
    byRound.push(datum);

    const date = new Date(roundDate(round));
    const key = monthKey(date);
    const bucket =
      monthBuckets.get(key) ??
      { date: new Date(date.getFullYear(), date.getMonth(), 1), totals: new Map() };
    for (const member of members) {
      bucket.totals.set(
        member.id,
        (bucket.totals.get(member.id) ?? 0) + (perMember.get(member.id) ?? 0),
      );
    }
    monthBuckets.set(key, bucket);
  });

  // Fill any empty months between the first and last round so the line is continuous.
  const byMonth: TimelineDatum[] = [];
  if (monthBuckets.size > 0) {
    const sortedMonths = [...monthBuckets.values()].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    const cursor = new Date(sortedMonths[0].date);
    const end = sortedMonths[sortedMonths.length - 1].date;
    while (cursor <= end) {
      const key = monthKey(cursor);
      const bucket = monthBuckets.get(key);
      const datum: TimelineDatum = {
        key,
        label: monthLabel(cursor),
        fullLabel: new Intl.DateTimeFormat("en-GB", {
          month: "long",
          year: "numeric",
        }).format(cursor),
      };
      for (const member of members) {
        datum[member.id] = bucket?.totals.get(member.id) ?? 0;
      }
      byMonth.push(datum);
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  // ---- Distribution: how often did a member's song land on N points ----
  const distributionCounts = new Map<number, Map<string, number>>();
  const zeroByMember = new Map<string, number>();
  for (const submission of submissions) {
    if (!roundHasScore.has(submission.round_id)) continue;
    const points = submissionPoints.get(submission.id) ?? 0;
    const bucket = distributionCounts.get(points) ?? new Map<string, number>();
    bucket.set(submission.member_id, (bucket.get(submission.member_id) ?? 0) + 1);
    distributionCounts.set(points, bucket);
    if (points === 0) {
      zeroByMember.set(
        submission.member_id,
        (zeroByMember.get(submission.member_id) ?? 0) + 1,
      );
    }
  }

  const distribution: DistributionDatum[] = [...distributionCounts.keys()]
    .sort((a, b) => a - b)
    .map((points) => {
      const bucket = distributionCounts.get(points)!;
      const datum: DistributionDatum = { points, label: String(points) };
      for (const member of members) datum[member.id] = bucket.get(member.id) ?? 0;
      return datum;
    });

  // ---- Most-used artists (artist_names is a comma-joined string, so split it) ----
  const artistCounts = new Map<
    string,
    { display: string; count: number; byMember: Map<string, number> }
  >();
  for (const submission of submissions) {
    for (const artist of splitArtists(submission.artist_names)) {
      const key = artist.toLowerCase();
      const entry =
        artistCounts.get(key) ?? { display: artist, count: 0, byMember: new Map() };
      entry.count += 1;
      entry.byMember.set(
        submission.member_id,
        (entry.byMember.get(submission.member_id) ?? 0) + 1,
      );
      artistCounts.set(key, entry);
    }
  }

  const topArtists: ArtistCount[] = [...artistCounts.values()]
    .map((entry) => {
      const top = maxEntry(entry.byMember);
      return { artist: entry.display, count: entry.count, topMemberId: top?.[0] ?? null };
    })
    .sort((a, b) => b.count - a.count || a.artist.localeCompare(b.artist))
    .slice(0, 8);

  // ---- Superlatives ----
  const nameById = new Map(members.map((m) => [m.id, m.name]));
  const colorById = new Map(members.map((m) => [m.id, m.color]));
  const superlatives: Superlative[] = [];

  const topGiver = maxEntry(givenTotals);
  if (topGiver) {
    superlatives.push({
      title: "Most generous",
      value: nameById.get(topGiver[0]) ?? "—",
      detail: `${topGiver[1]} points handed out`,
      color: colorById.get(topGiver[0]) ?? MEMBER_COLORS[0],
    });
  }

  const topReceiver = maxEntry(receivedTotals);
  if (topReceiver) {
    superlatives.push({
      title: "Crowd favourite",
      value: nameById.get(topReceiver[0]) ?? "—",
      detail: `${topReceiver[1]} points collected`,
      color: colorById.get(topReceiver[0]) ?? MEMBER_COLORS[0],
    });
  }

  let bestPair: { giverId: string; receiverId: string; points: number } | null = null;
  for (const cell of flow) {
    if (cell.giverId === cell.receiverId) continue;
    if (!bestPair || cell.points > bestPair.points) bestPair = cell;
  }
  if (bestPair && bestPair.points > 0) {
    superlatives.push({
      title: "Biggest supporter",
      value: `${nameById.get(bestPair.giverId) ?? "—"} → ${nameById.get(bestPair.receiverId) ?? "—"}`,
      detail: `${bestPair.points} points sent`,
      color: colorById.get(bestPair.giverId) ?? MEMBER_COLORS[0],
    });
  }

  const topZero = maxEntry(zeroByMember);
  if (topZero && topZero[1] > 0) {
    superlatives.push({
      title: "Hardest to please",
      value: nameById.get(topZero[0]) ?? "—",
      detail: `${topZero[1]} ${topZero[1] === 1 ? "song" : "songs"} scored zero`,
      color: colorById.get(topZero[0]) ?? MEMBER_COLORS[0],
    });
  }

  if (topArtists.length > 0) {
    const top = topArtists[0];
    superlatives.push({
      title: "House artist",
      value: top.artist,
      detail: `picked ${top.count} ${top.count === 1 ? "time" : "times"}`,
      color: top.topMemberId ? colorById.get(top.topMemberId) ?? MEMBER_COLORS[2] : MEMBER_COLORS[2],
    });
  }

  return {
    members,
    hasData: sortedRounds.length > 0 && submissions.length > 0,
    totals: {
      rounds: sortedRounds.length,
      submissions: submissions.length,
      pointsCast,
    },
    flow,
    flowMax,
    byRound,
    byMonth,
    distribution,
    topArtists,
    superlatives,
  };
}

function maxEntry(map: Map<string, number>): [string, number] | null {
  let best: [string, number] | null = null;
  for (const entry of map) {
    if (!best || entry[1] > best[1]) best = entry;
  }
  return best;
}
