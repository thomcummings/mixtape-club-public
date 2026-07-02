import { AppShell, EmptyState } from "@/components/shell";
import { Card, SectionHeading } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import {
  DistributionChart,
  TimelineChart,
  TopArtistsChart,
} from "@/components/analytics-charts";
import { requireProfile } from "@/lib/auth";
import { getCachedGroupAnalytics } from "@/lib/data";
import type { AnalyticsMember, FlowCell } from "@/lib/analytics";

export const metadata = {
  title: "Group analytics — Mixtape Club",
};

// Per-user, auth-gated, and backed by `noStore()` data — never statically
// prerender (unlike the other authed pages, this one has no searchParams to
// implicitly opt it into dynamic rendering).
export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const profile = await requireProfile();
  const analytics = await getCachedGroupAnalytics();

  return (
    <AppShell profile={profile}>
      <div className="space-y-6">
        <header className="animate-fade-up">
          <p className="font-label text-lg leading-none text-accent-2">
            the receipts
          </p>
          <h1 className="mt-1 text-4xl font-bold tracking-tight sm:text-5xl">
            Group analytics
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
            Everything the club has done across {analytics.totals.rounds} revealed{" "}
            {analytics.totals.rounds === 1 ? "round" : "rounds"} — who gives points
            to whom, how songs score, and the artists you keep coming back to.
          </p>
        </header>

        {!analytics.hasData ? (
          <EmptyState
            title="No revealed rounds yet"
            body="Analytics appear once a round has been revealed. Play a round through to results and the charts will fill in."
          />
        ) : (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <StatTile label="Revealed rounds" value={analytics.totals.rounds} />
              <StatTile label="Songs submitted" value={analytics.totals.submissions} />
              <StatTile label="Points cast" value={analytics.totals.pointsCast} />
            </section>

            {analytics.superlatives.length > 0 ? (
              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {analytics.superlatives.map((item) => (
                  <Card key={item.title} className="relative overflow-hidden p-4">
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-1"
                      style={{ background: item.color }}
                    />
                    <p className="font-label text-base leading-none text-accent-2">
                      {item.title}
                    </p>
                    <p
                      className="mt-2 truncate text-lg font-semibold"
                      title={item.value}
                    >
                      {item.value}
                    </p>
                    <p className="text-xs text-muted">{item.detail}</p>
                  </Card>
                ))}
              </section>
            ) : null}

            <ChartCard
              eyebrow="the long game"
              title="Points over time"
              subtitle="Points each member earned, by round or by month — per period or as a running total."
            >
              <TimelineChart
                byMonth={analytics.byMonth}
                byRound={analytics.byRound}
                members={analytics.members}
              />
            </ChartCard>

            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard
                eyebrow="the exchange"
                title="Who gives points to whom"
                subtitle="Rows hand points to columns. Brighter cells mean more points sent."
              >
                <PointsFlowMatrix
                  members={analytics.members}
                  flow={analytics.flow}
                  flowMax={analytics.flowMax}
                />
              </ChartCard>

              <ChartCard
                eyebrow="on repeat"
                title="Most-used artists"
                subtitle="How often each artist has shown up in a submission."
              >
                {analytics.topArtists.length > 0 ? (
                  <TopArtistsChart
                    artists={analytics.topArtists}
                    members={analytics.members}
                  />
                ) : (
                  <p className="text-sm text-muted">No artist data yet.</p>
                )}
              </ChartCard>
            </div>

            <ChartCard
              eyebrow="the spread"
              title="How songs score"
              subtitle="How often each member's song landed on a given point total — the left-most bar is shut-outs."
            >
              <DistributionChart
                distribution={analytics.distribution}
                members={analytics.members}
              />
            </ChartCard>
          </>
        )}
      </div>
    </AppShell>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="font-label text-base leading-none text-accent-2">{label}</p>
      <p className="mt-2 font-mono text-3xl font-semibold">
        <CountUp value={value} />
      </p>
    </Card>
  );
}

function ChartCard({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-6">
      <SectionHeading eyebrow={eyebrow} title={title} />
      <p className="mt-1 text-sm text-muted">{subtitle}</p>
      <div className="mt-5">{children}</div>
    </Card>
  );
}

function PointsFlowMatrix({
  members,
  flow,
  flowMax,
}: {
  members: AnalyticsMember[];
  flow: FlowCell[];
  flowMax: number;
}) {
  const pointsByPair = new Map(
    flow.map((cell) => [`${cell.giverId}:${cell.receiverId}`, cell.points]),
  );

  return (
    <div className="overflow-x-auto">
      <div
        className="grid min-w-[22rem] gap-1.5 text-sm"
        style={{
          gridTemplateColumns: `minmax(5rem, auto) repeat(${members.length}, minmax(0, 1fr))`,
        }}
      >
        <div className="flex items-end pb-1 text-xs text-muted">to →</div>
        {members.map((receiver) => (
          <div
            key={`head-${receiver.id}`}
            className="flex items-center justify-center gap-1.5 pb-1 text-center text-xs font-medium"
          >
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: receiver.color }}
            />
            <span className="truncate">{receiver.name}</span>
          </div>
        ))}

        {members.map((giver) => (
          <FlowRow
            key={`row-${giver.id}`}
            giver={giver}
            members={members}
            pointsByPair={pointsByPair}
            flowMax={flowMax}
          />
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        Diagonal is blank — members can&apos;t vote for their own songs.
      </p>
    </div>
  );
}

function FlowRow({
  giver,
  members,
  pointsByPair,
  flowMax,
}: {
  giver: AnalyticsMember;
  members: AnalyticsMember[];
  pointsByPair: Map<string, number>;
  flowMax: number;
}) {
  return (
    <>
      <div className="flex items-center gap-1.5 truncate pr-2 text-xs font-medium">
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full"
          style={{ background: giver.color }}
        />
        <span className="truncate">{giver.name}</span>
      </div>
      {members.map((receiver) => {
        const isSelf = giver.id === receiver.id;
        const points = pointsByPair.get(`${giver.id}:${receiver.id}`) ?? 0;
        const intensity = flowMax > 0 ? points / flowMax : 0;
        return (
          <div
            key={`${giver.id}:${receiver.id}`}
            title={
              isSelf ? undefined : `${giver.name} → ${receiver.name}: ${points} points`
            }
            className="grid aspect-[5/2] min-h-12 place-items-center rounded-lg border border-line-soft font-mono text-base"
            style={
              isSelf
                ? {
                    background:
                      "repeating-linear-gradient(45deg, transparent, transparent 6px, var(--line) 6px, var(--line) 7px)",
                  }
                : {
                    background: `color-mix(in oklab, ${giver.color} ${Math.round(
                      12 + intensity * 70,
                    )}%, var(--surface))`,
                  }
            }
          >
            {isSelf ? "" : points}
          </div>
        );
      })}
    </>
  );
}
