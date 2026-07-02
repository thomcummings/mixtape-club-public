"use client";

import { Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/button";
import { Meter } from "@/components/ui/meter";
import { SectionHeading } from "@/components/ui/card";
import { submitBallot } from "@/lib/actions/round";
import type { Submission, VoteAllocation } from "@/lib/domain";

export function VotingForm({
  roundId,
  pointsBudget,
  submissions,
  memberId,
  allocations,
}: {
  roundId: string;
  pointsBudget: number;
  submissions: Submission[];
  memberId: string;
  allocations: VoteAllocation[];
}) {
  const defaults = useMemo(() => {
    const allocationBySubmission = new Map(
      allocations.map((allocation) => [
        allocation.submission_id,
        allocation.points,
      ]),
    );

    return Object.fromEntries(
      submissions.map((submission) => [
        submission.id,
        allocationBySubmission.get(submission.id) ?? 0,
      ]),
    ) as Record<string, number>;
  }, [allocations, submissions]);

  const [pointsBySubmission, setPointsBySubmission] = useState(() => defaults);
  const eligibleCount = submissions.filter(
    (submission) => submission.member_id !== memberId,
  ).length;
  const total = submissions.reduce(
    (sum, submission) => sum + (pointsBySubmission[submission.id] ?? 0),
    0,
  );
  const remaining = pointsBudget - total;
  const exact = remaining === 0;

  function setSubmissionPoints(submissionId: string, points: number) {
    const nextPoints = Number.isFinite(points) ? Math.trunc(points) : 0;
    setPointsBySubmission((current) => ({
      ...current,
      [submissionId]: Math.min(pointsBudget, Math.max(0, nextPoints)),
    }));
  }

  return (
    <form
      action={submitBallot}
      className="rounded-xl border border-line-soft bg-surface p-5 shadow-md sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading
          eyebrow="Cast your vote"
          title="Vote"
        />
        <Button disabled={eligibleCount === 0 || !exact}>Submit ballot</Button>
      </div>
      <p className="mt-1 text-sm text-muted">
        Allocate exactly {pointsBudget} points to tracks from other members.
      </p>

      <div className="mt-4 rounded-lg border border-line-soft bg-surface-raised p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">
            Budget
          </span>
          <span
            key={remaining}
            className={`inline-flex animate-pop items-center rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums ${
              exact
                ? "bg-accent-2/15 text-accent-2"
                : remaining < 0
                  ? "bg-danger/15 text-danger"
                  : "bg-surface-overlay text-foreground"
            }`}
            aria-live="polite"
          >
            {exact
              ? `${total}/${pointsBudget} allocated`
              : `${Math.abs(remaining)} ${remaining > 0 ? "left" : "over"}`}
          </span>
        </div>
        <Meter value={total} max={pointsBudget} className="mt-3" />
      </div>

      <input type="hidden" name="round_id" value={roundId} />
      {eligibleCount === 0 ? (
        <p className="mt-4 rounded-lg border border-line-soft bg-surface-raised px-3 py-2 text-sm text-muted">
          Only your submissions are in this round right now, so there are no
          eligible tracks for you to vote on.
        </p>
      ) : null}
      <div className="mt-4 grid gap-2">
        {submissions.map((submission) => {
          const isOwn = submission.member_id === memberId;
          const value = isOwn ? 0 : (pointsBySubmission[submission.id] ?? 0);
          const hasPoints = value > 0;
          return (
            <div
              key={submission.id}
              className={`grid gap-3 rounded-lg border p-3 transition sm:grid-cols-[minmax(0,1fr)_auto] ${
                hasPoints
                  ? "border-accent-2/40 bg-accent-2/[0.06]"
                  : "border-line-soft bg-surface-raised"
              } ${isOwn ? "opacity-60" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {submission.track_name}
                </span>
                <span className="block truncate text-sm text-muted">
                  {submission.artist_names}
                </span>
                {isOwn ? (
                  <span className="mt-1 block text-xs text-muted">
                    Your submission, so you cannot vote for it.
                  </span>
                ) : null}
              </span>
              <div className="grid grid-cols-[auto_4.5rem_auto] items-center gap-2">
                <Button
                  aria-label={`Remove a point from ${submission.track_name}`}
                  size="icon"
                  disabled={isOwn || value === 0}
                  onClick={() => setSubmissionPoints(submission.id, value - 1)}
                  title="Remove point"
                  type="button"
                  variant="secondary"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </Button>
                <input
                  aria-label={`Points for ${submission.track_name}`}
                  className="h-10 w-full rounded-lg border border-line bg-surface px-2 text-center font-mono text-sm tabular-nums outline-none transition focus:border-accent-2 focus:ring-2 focus:ring-accent-2/30 disabled:opacity-45"
                  disabled={isOwn}
                  max={pointsBudget}
                  min={0}
                  name={`points_${submission.id}`}
                  onChange={(event) =>
                    setSubmissionPoints(submission.id, Number(event.target.value))
                  }
                  step={1}
                  type="number"
                  value={value}
                />
                <Button
                  aria-label={`Add a point to ${submission.track_name}`}
                  size="icon"
                  disabled={isOwn || remaining <= 0}
                  onClick={() => setSubmissionPoints(submission.id, value + 1)}
                  title="Add point"
                  type="button"
                  variant="secondary"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </form>
  );
}
