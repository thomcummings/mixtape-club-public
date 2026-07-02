import { Fragment } from "react";
import { formatDateTime, type RoundStatus } from "@/lib/domain";

type Step = { label: string; date: string | null };

const ACTIVE_INDEX: Record<RoundStatus, number> = {
  draft: 0,
  queued: 0,
  submissions_open: 0,
  listening_voting: 1,
  revealed: 2,
  archived: 2,
};

/**
 * Horizontal stepper that turns the abstract round status into a legible
 * journey: Submissions → Listening & voting → Revealed.
 */
export function PhaseTimeline({
  status,
  submissionClosesAt,
  votingClosesAt,
}: {
  status: RoundStatus;
  submissionClosesAt: string | null;
  votingClosesAt: string | null;
}) {
  const steps: Step[] = [
    { label: "Submissions", date: submissionClosesAt },
    { label: "Listening & voting", date: votingClosesAt },
    { label: "Revealed", date: null },
  ];
  const activeIndex = ACTIVE_INDEX[status];
  const started = status !== "draft" && status !== "queued";
  const finished = status === "revealed" || status === "archived";

  return (
    <div aria-label="Round progress">
      <div className="flex items-center">
        {steps.map((step, index) => {
          const done = index < activeIndex || (index === activeIndex && finished);
          const active = index === activeIndex && started && !finished;
          return (
            <Fragment key={step.label}>
              <span className="relative grid place-items-center">
                {active ? (
                  <span className="absolute size-5 animate-ping rounded-full bg-accent/40" />
                ) : null}
                <span
                  className={`relative size-3.5 rounded-full ring-2 ring-background ${
                    done
                      ? "bg-accent-2"
                      : active
                        ? "bg-accent"
                        : "bg-surface-overlay"
                  }`}
                />
              </span>
              {index < steps.length - 1 ? (
                <span
                  className={`h-0.5 flex-1 rounded-full ${
                    index < activeIndex ? "bg-accent-2" : "bg-line"
                  }`}
                />
              ) : null}
            </Fragment>
          );
        })}
      </div>
      <div className="mt-2 flex items-start">
        {steps.map((step, index) => {
          const active = index === activeIndex && started;
          return (
            <Fragment key={step.label}>
              <div
                className={`flex min-w-0 max-w-28 flex-col ${
                  index === 0
                    ? "items-start text-left"
                    : index === steps.length - 1
                      ? "items-end text-right"
                      : "items-center text-center"
                }`}
              >
                <span
                  className={`text-xs font-semibold uppercase tracking-wide ${
                    active ? "text-foreground" : "text-muted"
                  }`}
                >
                  {step.label}
                </span>
                {step.date ? (
                  <span className="text-[11px] text-muted">
                    {formatDateTime(step.date)}
                  </span>
                ) : null}
              </div>
              {index < steps.length - 1 ? (
                <span className="min-w-2 flex-1" aria-hidden="true" />
              ) : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
