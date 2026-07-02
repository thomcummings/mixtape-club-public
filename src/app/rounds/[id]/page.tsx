import {
  CalendarClock,
  Check,
  ExternalLink,
  Music2,
  Pencil,
  Trash2,
  Trophy,
} from "lucide-react";
import { notFound } from "next/navigation";
import { Button, LinkButton } from "@/components/button";
import { TrackSearch } from "@/components/track-search";
import { ToastMessage } from "@/components/toast-message";
import { VotingForm } from "@/components/voting-form";
import { AppShell, Badge, EmptyState } from "@/components/shell";
import { Card, SectionHeading } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import { PhaseTimeline } from "@/components/ui/phase-timeline";
import { Rank } from "@/components/ui/rank";
import { confirmSubmissions, deleteSubmission } from "@/lib/actions/round";
import { requireProfile } from "@/lib/auth";
import { getRoundPageData } from "@/lib/data";
import {
  formatDateTime,
  formatDuration,
  formatStatus,
  statusTone,
  type TrackResult,
} from "@/lib/domain";

export default async function RoundPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const [{ id }, { message }] = await Promise.all([params, searchParams]);
  const profile = await requireProfile();
  const data = await getRoundPageData(id, profile);

  if (!data) notFound();

  const { round } = data;
  const canEditUpcoming =
    profile.is_admin && ["draft", "queued"].includes(round.status);
  // Dedup against every track already in the round (all members' confirmed
  // tracks) plus the member's own drafts, which are not yet in visibleSubmissions.
  const knownSubmissions = [...data.visibleSubmissions, ...data.ownSubmissions];
  const existingArtistNames = knownSubmissions.flatMap((submission) =>
    submission.artist_names
      .split(",")
      .map((artist) => artist.trim())
      .filter(Boolean),
  );
  const existingTrackIds = knownSubmissions.map(
    (submission) => submission.spotify_track_id,
  );
  const draftCount = data.ownSubmissions.filter(
    (submission) => submission.confirmed_at === null,
  ).length;

  return (
    <AppShell profile={profile}>
      <ToastMessage message={message} />

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <section className="space-y-6 lg:col-span-2">
          <Card hero grain className="animate-rise p-6 sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-[image:var(--gradient-warm)] opacity-[0.18] blur-3xl"
            />
            <div className="relative">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <Badge className={statusTone(round.status)}>
                    {formatStatus(round.status)}
                  </Badge>
                  <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                    {round.title}
                  </h1>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-muted">
                    {round.prompt}
                  </p>
                </div>
                {canEditUpcoming ? (
                  <LinkButton
                    href={`/admin/rounds/${round.id}`}
                    variant="secondary"
                    size="sm"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    Edit details
                  </LinkButton>
                ) : null}
              </div>

              <div className="mt-6 border-t border-line-soft pt-5">
                <PhaseTimeline
                  status={round.status}
                  submissionClosesAt={round.submission_closes_at}
                  votingClosesAt={round.voting_closes_at}
                />
              </div>
            </div>
          </Card>

          {round.status === "submissions_open" ? (
            <Card className="p-5 sm:p-6">
              <TrackSearch
                existingArtistNames={existingArtistNames}
                existingTrackIds={existingTrackIds}
                ownSubmissionCount={data.ownSubmissions.length}
                roundId={round.id}
                submissionLimit={round.max_submissions_per_member}
              />
            </Card>
          ) : null}

          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionHeading eyebrow="Your tape" title="Your submissions" />
              {round.status === "submissions_open" && draftCount > 0 ? (
                <form action={confirmSubmissions}>
                  <input type="hidden" name="round_id" value={round.id} />
                  <Button size="sm" title="Confirm your draft tracks">
                    <Check className="size-4" aria-hidden="true" />
                    Confirm {draftCount} draft{draftCount === 1 ? "" : "s"}
                  </Button>
                </form>
              ) : null}
            </div>
            {round.status === "submissions_open" ? (
              <p className="mt-1 text-sm text-muted">
                Drafts are saved automatically but only count once confirmed.
              </p>
            ) : null}
            <div className="mt-4 grid gap-2">
              {data.ownSubmissions.map((submission) => {
                const isDraft = submission.confirmed_at === null;
                return (
                  <div
                    key={submission.id}
                    className="flex min-w-0 items-center gap-3 overflow-hidden rounded-lg border border-line-soft bg-surface-raised p-2.5"
                  >
                    <Artwork url={submission.artwork_url} />
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <p className="truncate font-medium">{submission.track_name}</p>
                      <p className="truncate text-sm text-muted">
                        {submission.artist_names} ·{" "}
                        {formatDuration(submission.duration_ms)}
                      </p>
                    </div>
                    <Badge
                      className={
                        isDraft
                          ? "shrink-0 border-accent-3/50 bg-accent-3/10 text-accent-3"
                          : "shrink-0 border-accent-2/50 bg-accent-2/10 text-accent-2"
                      }
                    >
                      {isDraft ? "Draft" : "Confirmed"}
                    </Badge>
                    {round.status === "submissions_open" ? (
                      <form action={deleteSubmission} className="shrink-0">
                        <input type="hidden" name="id" value={submission.id} />
                        <input type="hidden" name="round_id" value={round.id} />
                        <Button variant="ghost" size="icon" title="Remove submission">
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </form>
                    ) : null}
                  </div>
                );
              })}
              {data.ownSubmissions.length === 0 ? (
                <p className="text-sm text-muted">No tracks submitted yet.</p>
              ) : null}
            </div>
          </Card>

          {round.status === "listening_voting" ? (
            data.visibleSubmissions.length > 0 ? (
              <VotingForm
                allocations={data.allocations}
                memberId={profile.id}
                pointsBudget={round.points_budget}
                roundId={round.id}
                submissions={data.visibleSubmissions}
              />
            ) : (
              <EmptyState
                title="No tracks to vote on"
                body="This round has no submitted tracks."
              />
            )
          ) : null}

          {["revealed", "archived"].includes(round.status) ? (
            <Results results={data.results} isHistorical={round.is_historical} />
          ) : null}
        </section>

        <aside className="space-y-6 lg:col-span-1">
          <Card className="p-5 sm:p-6">
            <SectionHeading eyebrow="Liner notes" title="Round details" />
            <div className="mt-4 grid gap-3">
              <Info label="Phase" value={formatStatus(round.status)} />
              <Info
                label="Submission deadline"
                value={formatDateTime(round.submission_closes_at)}
              />
              <Info
                label="Voting deadline"
                value={formatDateTime(round.voting_closes_at)}
              />
              <Info
                label="Tracks per member"
                value={String(round.max_submissions_per_member)}
              />
              <Info label="Voting budget" value={`${round.points_budget} points`} />
            </div>
            <div className="mt-5 grid gap-2">
              {round.spotify_playlist_url ? (
                <LinkButton
                  href={round.spotify_playlist_url}
                  variant="secondary"
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Spotify playlist
                </LinkButton>
              ) : (
                <p className="text-sm leading-6 text-muted">
                  The playlist is generated automatically when submissions close.
                  Admins can also sync it from the admin page.
                </p>
              )}
              {round.last_playlist_sync_error ? (
                <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  {round.last_playlist_sync_error}
                </p>
              ) : null}
              {canEditUpcoming ? (
                <LinkButton
                  href={`/admin/rounds/${round.id}`}
                  variant="secondary"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit details
                </LinkButton>
              ) : null}
            </div>
          </Card>
        </aside>
      </div>
    </AppShell>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line-soft bg-surface-raised p-3">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted">
        <CalendarClock className="size-3.5" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-2 text-sm font-medium">{value}</p>
    </div>
  );
}

function Artwork({ url }: { url: string | null }) {
  if (!url) {
    return (
      <div className="grid size-12 shrink-0 place-items-center rounded-md bg-surface-overlay text-muted">
        <Music2 className="size-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    // Spotify serves artwork from many CDN hostnames, so a raw <img> is more
    // robust here than next/image's host allowlist. Lazy-load and fixed
    // dimensions keep it off the critical path and avoid layout shift.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      className="size-12 shrink-0 rounded-md object-cover"
      decoding="async"
      height={48}
      loading="lazy"
      src={url}
      width={48}
    />
  );
}

function Results({
  results,
  isHistorical,
}: {
  results: TrackResult[];
  isHistorical: boolean;
}) {
  return (
    <Card className="p-5 sm:p-6">
      <SectionHeading eyebrow="The reveal" title="Results" />
      <div className="mt-4 grid gap-3">
        {results.map((result, index) => {
          const isWinner = index === 0 && result.total_points > 0;
          return (
            <article
              key={result.id}
              style={{ "--stagger": index } as React.CSSProperties}
              className={`relative animate-rise overflow-hidden rounded-lg border p-4 ${
                isWinner
                  ? "border-accent-3/45 bg-accent-3/[0.06]"
                  : "border-line-soft bg-surface-raised"
              }`}
            >
              {isWinner ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 animate-shimmer bg-[length:220%_100%] bg-[linear-gradient(110deg,transparent_35%,color-mix(in_oklab,var(--accent-3)_22%,transparent)_50%,transparent_65%)]"
                />
              ) : null}
              <div className="relative flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Rank position={index + 1} />
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-semibold tracking-tight">
                      {result.track_name}
                    </h3>
                    <p className="text-sm text-muted">
                      {result.artist_names} · submitted by{" "}
                      <span className="text-foreground">
                        {result.submitter?.display_name ?? "Unknown"}
                      </span>
                    </p>
                  </div>
                </div>
                <div
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 ${
                    isWinner
                      ? "border-accent-3/50 bg-accent-3/10 text-accent-3"
                      : "border-accent/40 bg-accent/10 text-accent"
                  }`}
                >
                  <Trophy className="size-4" aria-hidden="true" />
                  <CountUp
                    value={result.total_points}
                    className="font-mono text-lg tabular-nums"
                  />
                </div>
              </div>
              <div className="relative mt-3 grid gap-1 border-t border-line-soft pt-3">
                {result.allocations.map((allocation) => (
                  <div
                    key={allocation.id}
                    className="flex justify-between gap-3 text-sm text-muted"
                  >
                    <span>{allocation.voter?.display_name ?? "Unknown voter"}</span>
                    <span className="font-mono tabular-nums">
                      {allocation.points}
                    </span>
                  </div>
                ))}
                {result.allocations.length === 0 ? (
                  <p className="text-sm text-muted">
                    {isHistorical
                      ? "Imported from Music League — per-vote breakdown not available."
                      : "No votes."}
                  </p>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </Card>
  );
}
