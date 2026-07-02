import {
  ArrowRight,
  Mail,
  Pencil,
  PlugZap,
  RefreshCw,
  Save,
  Trash2,
  UserPlus,
} from "lucide-react";
import { AppShell, Badge } from "@/components/shell";
import { Button, LinkButton } from "@/components/button";
import { DeleteRoundForm } from "@/components/delete-round-form";
import { Field, Input, Select } from "@/components/forms";
import { QueueOrderPanel } from "@/components/queue-order-panel";
import { RoundForm } from "@/components/round-form";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  normalizeRoundView,
  RoundViewTabs,
} from "@/components/round-view-tabs";
import { ToastMessage } from "@/components/toast-message";
import {
  advanceRoundStatus,
  deleteInvite,
  resendInvite,
  saveInvite,
  setRoundStatus,
  updateProfileAdmin,
} from "@/lib/actions/admin";
import { sendRoundNotification } from "@/lib/actions/email";
import { syncPlaylist } from "@/lib/actions/spotify";
import { requireAdmin } from "@/lib/auth";
import { getAdminData } from "@/lib/data";
import {
  EMAIL_EVENT_TYPES,
  ROUND_STATUSES,
  formatDateTime,
  formatStatus,
  isCurrentOrFutureRound,
  isPastRound,
  statusTone,
  type Round,
} from "@/lib/domain";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; rounds?: string }>;
}) {
  const [{ message, rounds }, profile] = await Promise.all([
    searchParams,
    requireAdmin(),
  ]);
  const data = await getAdminData();
  const roundView = normalizeRoundView(rounds);
  const currentRounds = data.rounds.filter(isCurrentOrFutureRound);
  const pastRounds = data.rounds.filter(isPastRound);
  const visibleRounds = roundView === "past" ? pastRounds : currentRounds;
  const queuedRounds = currentRounds.filter((round) => round.status === "queued");
  const defaultAfterRound = getDefaultAfterRound(
    currentRounds.length > 0 ? currentRounds : data.rounds,
  );

  return (
    <AppShell profile={profile}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-muted">
            Rounds, members, integrations, and lifecycle emails.
          </p>
        </div>
        <LinkButton href="/" variant="secondary">
          Dashboard
        </LinkButton>
      </div>

      <ToastMessage message={message} />

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <section className="space-y-6">
          <RoundForm defaultAfterRound={defaultAfterRound} />
          <section className="rounded-xl border border-line-soft bg-surface p-5 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold tracking-tight">Rounds</h2>
              <RoundViewTabs
                active={roundView}
                basePath="/admin"
                currentCount={currentRounds.length}
                pastCount={pastRounds.length}
              />
            </div>
            <div className="mt-4 grid gap-3">
              {roundView !== "past" && queuedRounds.length > 1 ? (
                <QueueOrderPanel rounds={queuedRounds} />
              ) : null}

              {visibleRounds.map((round) => (
                <article
                  key={round.id}
                  className="rounded-xl border border-line-soft bg-surface-raised p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Badge className={statusTone(round.status)}>
                        {formatStatus(round.status)}
                      </Badge>
                      <h3 className="mt-2 truncate text-lg font-semibold">
                        {round.title}
                      </h3>
                      <p className="text-sm text-muted">
                        {round.max_submissions_per_member} tracks ·{" "}
                        {round.points_budget} points · voting deadline{" "}
                        {formatDateTime(round.voting_closes_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <LinkButton
                        href={`/admin/rounds/${round.id}`}
                        variant="secondary"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Edit
                      </LinkButton>
                      <LinkButton href={`/rounds/${round.id}`} variant="secondary">
                        Open
                      </LinkButton>
                      <DeleteRoundForm roundId={round.id} roundTitle={round.title} />
                    </div>
                  </div>

                  <div className="mt-4 grid min-w-0 gap-3">
                    <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
                      <form
                        action={setRoundStatus}
                        className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2"
                      >
                        <input type="hidden" name="id" value={round.id} />
                        <Select
                          className="min-w-0 w-full"
                          name="status"
                          defaultValue={round.status}
                        >
                          {ROUND_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {formatStatus(status)}
                            </option>
                          ))}
                        </Select>
                        <Button variant="secondary" title="Change phase">
                          <Save className="size-4" aria-hidden="true" />
                        </Button>
                      </form>

                      <div className="flex min-w-0 flex-wrap gap-2">
                        <form action={advanceRoundStatus} className="min-w-0 flex-1 basis-36">
                          <input type="hidden" name="id" value={round.id} />
                          <Button
                            className="w-full min-w-0 whitespace-nowrap"
                            disabled={round.status === "archived"}
                            title="Advance to next stage"
                            variant="secondary"
                          >
                            <ArrowRight className="size-4" aria-hidden="true" />
                            Advance
                          </Button>
                        </form>

                        <form action={syncPlaylist} className="min-w-0 flex-1 basis-36">
                          <input type="hidden" name="round_id" value={round.id} />
                          <SubmitButton
                            className="w-full min-w-0 whitespace-nowrap"
                            variant="secondary"
                            title="Sync playlist"
                            loader
                          >
                            <RefreshCw className="size-4" aria-hidden="true" />
                            Sync playlist
                          </SubmitButton>
                        </form>
                      </div>
                    </div>

                    <form
                      action={sendRoundNotification}
                      className="grid min-w-0 gap-3 rounded-lg border border-line-soft bg-surface-raised p-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center"
                    >
                      <input type="hidden" name="round_id" value={round.id} />
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-muted">
                        <Mail className="size-4" aria-hidden="true" />
                        Notification
                      </span>
                      <Select
                        className="min-w-0 w-full"
                        name="type"
                        defaultValue="round_opened"
                      >
                        {EMAIL_EVENT_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type.replaceAll("_", " ")}
                          </option>
                        ))}
                      </Select>
                      <SubmitButton variant="secondary" title="Send email" loader>
                        <Mail className="size-4" aria-hidden="true" />
                        Send
                      </SubmitButton>
                    </form>
                  </div>
                </article>
              ))}
              {visibleRounds.length === 0 ? (
                <p className="text-sm text-muted">
                  {roundView === "past"
                    ? "No past rounds yet."
                    : "No current or future rounds yet."}
                </p>
              ) : null}
            </div>
          </section>
        </section>

        <aside className="space-y-6">
          <section className="rounded-xl border border-line-soft bg-surface p-5 shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">Spotify</h2>
                <p className="mt-1 text-sm text-muted">
                  {data.spotifyConnection
                    ? `Connected as ${data.spotifyConnection.display_name ?? data.spotifyConnection.spotify_user_id}`
                    : "Not connected"}
                </p>
                {data.spotifyConnection ? (
                  <Badge className="mt-3 border-accent-2/50 bg-accent-2/10 text-accent-2">
                    Connected
                  </Badge>
                ) : null}
              </div>
              <LinkButton href="/api/spotify/connect" variant="secondary">
                <PlugZap className="size-4" aria-hidden="true" />
                {data.spotifyConnection ? "Reconnect" : "Connect"}
              </LinkButton>
            </div>
          </section>

          <InviteManager invites={data.invites} />
          <MemberManager profiles={data.profiles} />

          <section className="rounded-xl border border-line-soft bg-surface p-5 shadow-md">
            <h2 className="text-xl font-semibold tracking-tight">Recent email events</h2>
            <div className="mt-4 space-y-2">
              {data.emailEvents.map((event) => (
                <div
                  key={event.id}
                  className="rounded-lg border border-line-soft bg-surface-raised p-3"
                >
                  <p className="font-medium">{event.type.replaceAll("_", " ")}</p>
                  <p className="text-sm text-muted">
                    {event.status} · {formatDateTime(event.created_at)}
                  </p>
                  {event.error ? (
                    <p className="mt-1 text-sm text-danger">{event.error}</p>
                  ) : null}
                </div>
              ))}
              {data.emailEvents.length === 0 ? (
                <p className="text-sm text-muted">No email events yet.</p>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}

function getDefaultAfterRound(rounds: Round[]) {
  return rounds.reduce<Round | null>((latest, round) => {
    if (!latest) return round;
    return new Date(round.voting_closes_at).getTime() >
      new Date(latest.voting_closes_at).getTime()
      ? round
      : latest;
  }, null);
}

function InviteManager({
  invites,
}: {
  invites: Array<{
    email: string;
    display_name: string | null;
    is_admin: boolean;
    accepted_at: string | null;
  }>;
}) {
  return (
    <section className="rounded-xl border border-line-soft bg-surface p-5 shadow-md">
      <h2 className="text-xl font-semibold tracking-tight">Invites</h2>
      <form action={saveInvite} className="mt-4 grid gap-3">
        <Field label="Email">
          <Input name="email" type="email" placeholder="friend@example.com" required />
        </Field>
        <Field label="Display name">
          <Input name="display_name" placeholder="Friend" />
        </Field>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input name="is_admin" type="checkbox" className="size-4 accent-[var(--accent)]" />
          Admin
        </label>
        <Button>
          <UserPlus className="size-4" aria-hidden="true" />
          Save invite
        </Button>
      </form>

      <div className="mt-4 space-y-2">
        {invites.map((invite) => (
          <div
            key={invite.email}
            className="flex items-center justify-between gap-3 rounded-lg border border-line-soft bg-surface-raised p-3"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{invite.display_name ?? invite.email}</p>
              <p className="truncate text-sm text-muted">
                {invite.email} · {invite.is_admin ? "admin" : "member"}
                {invite.accepted_at ? " · accepted" : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <form action={resendInvite}>
                <input type="hidden" name="email" value={invite.email} />
                <Button variant="ghost" title="Resend invitation">
                  <Mail className="size-4" aria-hidden="true" />
                  <span className="sr-only">Resend invitation</span>
                </Button>
              </form>
              <form action={deleteInvite}>
                <input type="hidden" name="email" value={invite.email} />
                <Button variant="ghost" title="Remove invite">
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </form>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MemberManager({
  profiles,
}: {
  profiles: Array<{
    id: string;
    email: string;
    display_name: string;
    is_admin: boolean;
  }>;
}) {
  return (
    <section className="rounded-xl border border-line-soft bg-surface p-5 shadow-md">
      <h2 className="text-xl font-semibold tracking-tight">Members</h2>
      <div className="mt-4 space-y-2">
        {profiles.map((profile) => (
          <form
            action={updateProfileAdmin}
            key={profile.id}
            className="grid gap-2 rounded-lg border border-line-soft bg-surface-raised p-3"
          >
            <input type="hidden" name="id" value={profile.id} />
            <Input name="display_name" defaultValue={profile.display_name} required />
            <div className="flex min-w-0 items-center justify-between gap-3">
              <span className="min-w-0 flex-1 truncate text-sm text-muted">
                {profile.email}
              </span>
              <label className="flex shrink-0 items-center gap-2 text-sm text-muted">
                <input
                  name="is_admin"
                  type="checkbox"
                  defaultChecked={profile.is_admin}
                  className="size-4 accent-[var(--accent)]"
                />
                Admin
              </label>
              <Button variant="secondary" title="Save member">
                <Save className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        ))}
        {profiles.length === 0 ? (
          <p className="text-sm text-muted">No members have signed in yet.</p>
        ) : null}
      </div>
    </section>
  );
}
