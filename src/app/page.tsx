import { ArrowRight, CalendarClock, ListMusic, Trophy } from "lucide-react";
import Link from "next/link";
import { AppShell, Badge, EmptyState } from "@/components/shell";
import { LinkButton } from "@/components/button";
import { Card, SectionHeading } from "@/components/ui/card";
import { Countdown } from "@/components/ui/countdown";
import { CountUp } from "@/components/ui/count-up";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Rank } from "@/components/ui/rank";
import {
  normalizeRoundView,
  RoundViewTabs,
} from "@/components/round-view-tabs";
import { getAuthContext, requireProfile } from "@/lib/auth";
import {
  formatDateTime,
  formatStatus,
  isCurrentOrFutureRound,
  isPastRound,
  nextActionForRound,
  statusTone,
  type Round,
} from "@/lib/domain";
import { getDashboardData } from "@/lib/data";

function nextDeadline(round: Round) {
  if (round.status === "submissions_open")
    return { label: "Submissions close", target: round.submission_closes_at };
  if (round.status === "listening_voting")
    return { label: "Voting closes", target: round.voting_closes_at };
  return { label: "Voting closes", target: round.voting_closes_at };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ rounds?: string }>;
}) {
  const { rounds } = await searchParams;
  const context = await getAuthContext();
  if (!context.configured) {
    return <SetupRedirect />;
  }

  const profile = await requireProfile();
  const data = await getDashboardData(profile);
  const roundView = normalizeRoundView(rounds);
  const currentRounds = data.rounds.filter(isCurrentOrFutureRound);
  const pastRounds = data.rounds.filter(isPastRound);
  const visibleRounds = roundView === "past" ? pastRounds : currentRounds;
  const showRing = data.activeRound?.status === "submissions_open";
  // ownSubmissions now includes unconfirmed drafts; only confirmed picks count.
  const confirmedSubmissionCount = data.ownSubmissions.filter(
    (submission) => submission.confirmed_at !== null,
  ).length;

  return (
    <AppShell profile={profile}>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="space-y-6">
          {data.activeRound ? (
            <Card hero grain className="animate-rise p-6 sm:p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-[image:var(--gradient-warm)] opacity-20 blur-3xl"
              />
              <div className="relative">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Badge className={statusTone(data.activeRound.status)}>
                      {formatStatus(data.activeRound.status)}
                    </Badge>
                    <h1 className="mt-4 text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
                      {data.activeRound.title}
                    </h1>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
                      {data.activeRound.prompt}
                    </p>
                  </div>
                  {showRing ? (
                    <div className="flex flex-col items-center gap-1">
                      <ProgressRing
                        value={confirmedSubmissionCount}
                        max={data.activeRound.max_submissions_per_member}
                        size={76}
                        label="Your submissions"
                      />
                      <span className="text-xs font-medium uppercase tracking-wide text-muted">
                        Submitted
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  <Metric
                    icon={<CalendarClock className="size-4" />}
                    label={nextDeadline(data.activeRound).label}
                    value={
                      <Countdown
                        target={nextDeadline(data.activeRound).target}
                        closedLabel="Closing"
                      />
                    }
                  />
                  <Metric
                    icon={<Trophy className="size-4" />}
                    label="Points budget"
                    value={String(data.activeRound.points_budget)}
                  />
                  <Metric
                    icon={<ListMusic className="size-4" />}
                    label="Next action"
                    value={nextActionForRound(
                      data.activeRound,
                      confirmedSubmissionCount,
                      Boolean(data.ballot?.submitted_at),
                    )}
                  />
                </div>

                <div className="mt-6">
                  <LinkButton href={`/rounds/${data.activeRound.id}`}>
                    Open round
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </LinkButton>
                </div>
              </div>
            </Card>
          ) : (
            <EmptyState
              title="No rounds yet"
              body="Once an admin creates the first themed round, it will appear here."
              note="Hang tight — side A is coming."
              action={
                profile.is_admin ? (
                  <LinkButton href="/admin">Create round</LinkButton>
                ) : null
              }
            />
          )}

          <Card className="p-6">
            <SectionHeading
              eyebrow="The collection"
              title="Rounds"
              action={
                <RoundViewTabs
                  active={roundView}
                  basePath="/"
                  currentCount={currentRounds.length}
                  pastCount={pastRounds.length}
                />
              }
            />
            <div className="mt-4 space-y-1">
              {visibleRounds.map((round) => (
                <Link
                  key={round.id}
                  href={`/rounds/${round.id}`}
                  className="group flex items-center justify-between gap-4 rounded-lg px-3 py-3 transition duration-[var(--dur-fast)] hover:bg-surface-overlay"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {round.title}
                    </span>
                    <span className="text-sm text-muted">
                      Voting deadline {formatDateTime(round.voting_closes_at)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge className={statusTone(round.status)}>
                      {formatStatus(round.status)}
                    </Badge>
                    <ArrowRight
                      className="size-4 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              ))}
              {visibleRounds.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted">
                  {roundView === "past"
                    ? "No past rounds yet."
                    : "No current or future rounds yet."}
                </p>
              ) : null}
            </div>
          </Card>
        </section>

        <Card as="aside" className="h-fit p-6">
          <SectionHeading eyebrow="Standings" title="Season leaderboard" />
          <div className="mt-4 space-y-2">
            {data.leaderboard.map((row, index) => (
              <div
                key={row.profile.id}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition ${
                  index === 0
                    ? "bg-accent-3/10 ring-1 ring-accent-3/30"
                    : "bg-surface-raised"
                }`}
              >
                <Rank position={index + 1} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {row.profile.display_name}
                  </p>
                  <p className="text-xs text-muted">
                    {row.rounds_entered} revealed rounds
                  </p>
                </div>
                <CountUp
                  value={row.total_points}
                  className="font-mono text-lg tabular-nums"
                />
              </div>
            ))}
            {data.leaderboard.length === 0 ? (
              <p className="text-sm text-muted">No revealed results yet.</p>
            ) : null}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}

function SetupRedirect() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
      <Card className="max-w-md p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Setup needed</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Supabase environment variables are missing.
        </p>
        <div className="mt-5">
          <LinkButton href="/setup">Open setup</LinkButton>
        </div>
      </Card>
    </main>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-line-soft bg-surface-raised/70 p-3">
      <div className="flex items-center gap-2 text-muted">
        {icon}
        <span className="text-xs font-medium uppercase tracking-wide">
          {label}
        </span>
      </div>
      <p className="mt-2 text-xl font-semibold">{value}</p>
    </div>
  );
}
