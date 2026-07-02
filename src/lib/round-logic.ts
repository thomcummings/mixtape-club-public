import type { Round, RoundStatus } from "@/lib/domain";

/**
 * Pure round-advancement logic, extracted from the data layer so it can be
 * unit-tested without a database. The data layer is responsible for fetching
 * the rows; these functions only make decisions.
 */

/** True when every active member has reached the per-member submission limit. */
export function haveAllMembersSubmitted(
  memberIds: string[],
  submissionMemberIds: string[],
  maxSubmissionsPerMember: number,
): boolean {
  if (memberIds.length === 0) return false;

  const counts = new Map<string, number>();
  for (const memberId of submissionMemberIds) {
    counts.set(memberId, (counts.get(memberId) ?? 0) + 1);
  }

  return memberIds.every(
    (memberId) => (counts.get(memberId) ?? 0) >= maxSubmissionsPerMember,
  );
}

/**
 * Members eligible to vote: a member can vote only if at least one submission
 * exists from someone other than themselves.
 */
export function eligibleVoterIds(
  memberIds: string[],
  submitterIds: string[],
): string[] {
  const submitters = new Set(submitterIds);
  return memberIds.filter((memberId) =>
    [...submitters].some((submitterId) => submitterId !== memberId),
  );
}

/** True when every eligible voter has a finalized ballot. */
export function haveAllEligibleMembersVoted(
  memberIds: string[],
  submitterIds: string[],
  votedMemberIds: string[],
): boolean {
  if (memberIds.length === 0) return false;

  const eligible = eligibleVoterIds(memberIds, submitterIds);
  if (eligible.length === 0) return false;

  const voted = new Set(votedMemberIds);
  return eligible.every((memberId) => voted.has(memberId));
}

/**
 * Decide the next status a round should automatically transition to, given the
 * current time and whether the completion conditions are met. Returns the
 * current status when no transition is warranted.
 */
export function automaticNextStatus(
  round: Pick<
    Round,
    "status" | "submission_closes_at" | "voting_closes_at"
  >,
  facts: { now: Date; allSubmitted: boolean; allVoted: boolean },
): RoundStatus {
  if (round.status === "submissions_open") {
    const deadlineReached = facts.now >= new Date(round.submission_closes_at);
    return deadlineReached || facts.allSubmitted
      ? "listening_voting"
      : round.status;
  }

  if (round.status === "listening_voting") {
    const deadlineReached = facts.now >= new Date(round.voting_closes_at);
    return deadlineReached || facts.allVoted ? "revealed" : round.status;
  }

  return round.status;
}

/**
 * Derive the status a round should *display* as, based purely on its deadlines
 * and the current time. This is a write-free, query-free projection used on the
 * read path so navigations don't have to block on database round-trips (or a
 * Spotify sync) just to reflect a deadline that has already passed.
 *
 * Early completion (everyone submitted / everyone voted) is not considered here
 * because detecting it requires counting rows; those transitions are persisted
 * by the server actions that cause them and by the background advancement job.
 * Deadlines, however, are knowable from the round row alone, so we can advance
 * the displayed phase immediately and let persistence catch up out of band.
 */
export function deriveDisplayStatus(
  round: Pick<Round, "status" | "submission_closes_at" | "voting_closes_at">,
  now: Date = new Date(),
): RoundStatus {
  const facts = { now, allSubmitted: false, allVoted: false };
  let status = round.status;

  if (status === "submissions_open") {
    status = automaticNextStatus({ ...round, status }, facts);
  }
  if (status === "listening_voting") {
    status = automaticNextStatus({ ...round, status }, facts);
  }

  return status;
}
