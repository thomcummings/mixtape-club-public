"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { PROFILES_CACHE_TAG } from "@/lib/data";
import {
  ROUND_STATUSES,
  type MemberInvite,
  type Round,
  type RoundStatus,
} from "@/lib/domain";
import { getSiteUrl } from "@/lib/env";
import { sendMemberInviteEmail } from "@/lib/email";
import { syncRoundPlaylist } from "@/lib/spotify";
import { createAdminClient } from "@/lib/supabase/admin";

const roundSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(120),
  prompt: z.string().trim().min(2).max(1000),
  status: z.enum(ROUND_STATUSES).default("draft"),
  submission_opens_at: z.string().optional(),
  submission_closes_at: z.string().min(1),
  voting_closes_at: z.string().min(1),
  max_submissions_per_member: z.coerce.number().int().min(1).max(20),
  points_budget: z.coerce.number().int().min(1).max(100),
});

const QUEUE_GAP_MS = 60_000;
const FALLBACK_SUBMISSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const FALLBACK_VOTING_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

function toIsoLocal(value: string) {
  return new Date(value).toISOString();
}

export async function saveRound(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = roundSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    redirect(`/admin?message=${encodeURIComponent("Round fields are invalid.")}`);
  }

  const db = createAdminClient();
  const values = parsed.data;
  const submissionDeadline = toIsoLocal(values.submission_closes_at);
  const votingDeadline = toIsoLocal(values.voting_closes_at);
  if (new Date(submissionDeadline) >= new Date(votingDeadline)) {
    redirect(
      `/admin?message=${encodeURIComponent(
        "Voting deadline must be after the submission deadline.",
      )}`,
    );
  }

  const payload = {
    title: values.title,
    prompt: values.prompt,
    status: values.status,
    submission_opens_at: values.submission_opens_at
      ? toIsoLocal(values.submission_opens_at)
      : new Date().toISOString(),
    submission_closes_at: submissionDeadline,
    voting_closes_at: votingDeadline,
    max_submissions_per_member: values.max_submissions_per_member,
    points_budget: values.points_budget,
  };

  const query = values.id
    ? db.from("rounds").update(payload).eq("id", values.id).select("id").single()
    : db
        .from("rounds")
        .insert({ ...payload, created_by: admin.id })
        .select("id")
        .single();

  const { data, error } = await query;
  if (error) {
    redirect(`/admin?message=${encodeURIComponent(error.message)}`);
  }

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: values.id ? "round.updated" : "round.created",
    entity_type: "round",
    entity_id: data.id,
    metadata: payload,
  });

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath(`/admin/rounds/${data.id}`);
  revalidatePath(`/rounds/${data.id}`);
  redirect(`/admin?message=${encodeURIComponent("Round saved.")}`);
}

export async function setRoundStatus(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      id: z.string().uuid(),
      status: z.enum(ROUND_STATUSES),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid status change.");

  const db = createAdminClient();
  const { error } = await db
    .from("rounds")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);

  if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "round.status_changed",
    entity_type: "round",
    entity_id: parsed.data.id,
    metadata: { status: parsed.data.status },
  });

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath(`/admin/rounds/${parsed.data.id}`);
  revalidatePath(`/rounds/${parsed.data.id}`);
  redirect("/admin?message=Phase changed.");
}

export async function advanceRoundStatus(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      id: z.string().uuid(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid round.");

  const db = createAdminClient();
  const { data: round, error: roundError } = await db
    .from("rounds")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle<Round>();

  if (roundError) redirect(`/admin?message=${encodeURIComponent(roundError.message)}`);
  if (!round) redirect("/admin?message=Round not found.");

  const nextStatus = nextRoundStatus(round.status);
  if (!nextStatus) {
    redirect("/admin?message=Round is already archived.");
  }

  let syncError: string | null = null;
  if (round.status === "submissions_open" && nextStatus === "listening_voting") {
    try {
      await syncRoundPlaylist({
        round,
        actorMemberId: admin.id,
        advanceToVoting: true,
      });
    } catch (error) {
      syncError = error instanceof Error ? error.message : "Spotify sync failed.";
      const { error: statusError } = await db
        .from("rounds")
        .update({ status: nextStatus })
        .eq("id", round.id);
      if (statusError) {
        redirect(`/admin?message=${encodeURIComponent(statusError.message)}`);
      }
    }
  } else {
    const payload: { status: RoundStatus; submission_opens_at?: string } = {
      status: nextStatus,
    };
    if (round.status === "queued" && nextStatus === "submissions_open") {
      payload.submission_opens_at = new Date().toISOString();
    }

    const { error } = await db
      .from("rounds")
      .update(payload)
      .eq("id", round.id);

    if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);
  }

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "round.advanced",
    entity_type: "round",
    entity_id: round.id,
    metadata: {
      from: round.status,
      to: nextStatus,
      spotify_sync_error: syncError,
    },
  });

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath(`/admin/rounds/${round.id}`);
  revalidatePath(`/rounds/${round.id}`);

  const message = syncError
    ? `Advanced to ${nextStatus.replaceAll("_", " ")}. Spotify sync failed: ${syncError}`
    : `Advanced to ${nextStatus.replaceAll("_", " ")}.`;
  redirect(`/admin?message=${encodeURIComponent(message)}`);
}

export async function deleteRound(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      id: z.string().uuid(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid round.");

  const db = createAdminClient();
  const { data: round, error: roundError } = await db
    .from("rounds")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle<Round>();

  if (roundError) redirect(`/admin?message=${encodeURIComponent(roundError.message)}`);
  if (!round) redirect("/admin?message=Round not found.");

  const [submissions, ballots, emailEvents] = await Promise.all([
    db
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("round_id", round.id),
    db
      .from("ballots")
      .select("id", { count: "exact", head: true })
      .eq("round_id", round.id),
    db
      .from("email_events")
      .select("id", { count: "exact", head: true })
      .eq("round_id", round.id),
  ]);
  const countError = submissions.error ?? ballots.error ?? emailEvents.error;
  if (countError) redirect(`/admin?message=${encodeURIComponent(countError.message)}`);

  const { error } = await db.from("rounds").delete().eq("id", round.id);
  if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "round.deleted",
    entity_type: "round",
    entity_id: round.id,
    metadata: {
      title: round.title,
      status: round.status,
      spotify_playlist_id: round.spotify_playlist_id,
      spotify_playlist_url: round.spotify_playlist_url,
      submission_count: submissions.count ?? 0,
      ballot_count: ballots.count ?? 0,
      email_event_count: emailEvents.count ?? 0,
    },
  });

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath(`/admin/rounds/${round.id}`);
  revalidatePath(`/rounds/${round.id}`);
  redirect("/admin?message=Round deleted.");
}

export async function reorderQueuedRounds(formData: FormData) {
  const admin = await requireAdmin();
  const rawOrder = formData.get("ordered_ids");
  if (typeof rawOrder !== "string") {
    redirect("/admin?message=Invalid queue order.");
  }

  let order: unknown;
  try {
    order = JSON.parse(rawOrder);
  } catch {
    redirect("/admin?message=Invalid queue order.");
  }

  const parsed = z.array(z.string().uuid()).min(2).safeParse(order);
  if (!parsed.success) redirect("/admin?message=Invalid queue order.");

  const db = createAdminClient();
  const { data: queuedRounds, error: queuedError } = await db
    .from("rounds")
    .select("*")
    .eq("status", "queued")
    .returns<Round[]>();

  if (queuedError) redirect(`/admin?message=${encodeURIComponent(queuedError.message)}`);
  if ((queuedRounds ?? []).length < 2) {
    redirect("/admin?message=There are not enough queued rounds to reorder.");
  }

  const queuedById = new Map((queuedRounds ?? []).map((round) => [round.id, round]));
  const uniqueIds = new Set(parsed.data);
  const queueIds = new Set(queuedById.keys());
  const orderMatchesQueue =
    uniqueIds.size === parsed.data.length &&
    uniqueIds.size === queueIds.size &&
    parsed.data.every((id) => queueIds.has(id));

  if (!orderMatchesQueue) {
    redirect("/admin?message=The queue changed. Reload and try again.");
  }

  const { data: activeRounds, error: activeError } = await db
    .from("rounds")
    .select("*")
    .in("status", ["submissions_open", "listening_voting"])
    .returns<Round[]>();

  if (activeError) redirect(`/admin?message=${encodeURIComponent(activeError.message)}`);

  const earliestQueuedStart = Math.min(
    ...(queuedRounds ?? []).map((round) => new Date(round.submission_opens_at).getTime()),
  );
  const activeAnchor = Math.max(
    ...((activeRounds ?? []).map((round) => new Date(round.voting_closes_at).getTime())),
    Number.NEGATIVE_INFINITY,
  );
  let nextStart = new Date(
    Math.max(
      earliestQueuedStart,
      Number.isFinite(activeAnchor)
        ? activeAnchor + QUEUE_GAP_MS
        : Number.NEGATIVE_INFINITY,
    ),
  );

  const updates = parsed.data.map((id) => {
    const round = queuedById.get(id);
    if (!round) throw new Error("Round missing from queued map.");

    const submissionDuration = positiveDuration(
      new Date(round.submission_closes_at).getTime() -
        new Date(round.submission_opens_at).getTime(),
      FALLBACK_SUBMISSION_DURATION_MS,
    );
    const votingDuration = positiveDuration(
      new Date(round.voting_closes_at).getTime() -
        new Date(round.submission_closes_at).getTime(),
      FALLBACK_VOTING_DURATION_MS,
    );
    const submissionOpensAt = nextStart;
    const submissionClosesAt = new Date(submissionOpensAt.getTime() + submissionDuration);
    const votingClosesAt = new Date(submissionClosesAt.getTime() + votingDuration);
    nextStart = new Date(votingClosesAt.getTime() + QUEUE_GAP_MS);

    return {
      id: round.id,
      submission_opens_at: submissionOpensAt.toISOString(),
      submission_closes_at: submissionClosesAt.toISOString(),
      voting_closes_at: votingClosesAt.toISOString(),
    };
  });

  for (const update of updates) {
    const { error } = await db
      .from("rounds")
      .update({
        submission_opens_at: update.submission_opens_at,
        submission_closes_at: update.submission_closes_at,
        voting_closes_at: update.voting_closes_at,
      })
      .eq("id", update.id)
      .eq("status", "queued");

    if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);
  }

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "round_queue.reordered",
    entity_type: "round",
    metadata: { ordered_ids: parsed.data, schedule: updates },
  });

  revalidatePath("/");
  revalidatePath("/admin");
  for (const update of updates) {
    revalidatePath(`/admin/rounds/${update.id}`);
    revalidatePath(`/rounds/${update.id}`);
  }
  redirect("/admin?message=Queue reordered.");
}

function positiveDuration(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function nextRoundStatus(status: RoundStatus): RoundStatus | null {
  const transitions: Record<RoundStatus, RoundStatus | null> = {
    draft: "queued",
    queued: "submissions_open",
    submissions_open: "listening_voting",
    listening_voting: "revealed",
    revealed: "archived",
    archived: null,
  };

  return transitions[status];
}

export async function updateProfileAdmin(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      id: z.string().uuid(),
      display_name: z.string().min(1).max(80),
      is_admin: z.enum(["on"]).optional(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid member update.");

  const db = createAdminClient();
  const isAdmin = parsed.data.is_admin === "on";
  const { error } = await db
    .from("profiles")
    .update({
      display_name: parsed.data.display_name,
      is_admin: isAdmin,
    })
    .eq("id", parsed.data.id);

  if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "profile.updated",
    entity_type: "profile",
    entity_id: parsed.data.id,
    metadata: { is_admin: isAdmin },
  });

  revalidateTag(PROFILES_CACHE_TAG, "max");
  revalidatePath("/");
  revalidatePath("/admin");
  redirect("/admin?message=Member updated.");
}

export async function saveInvite(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      email: z.email().trim().toLowerCase(),
      display_name: z.string().max(80).optional(),
      is_admin: z.enum(["on"]).optional(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid invite.");

  const db = createAdminClient();
  const payload = {
    email: parsed.data.email,
    display_name: parsed.data.display_name || null,
    is_admin: parsed.data.is_admin === "on",
    invited_by: admin.id,
  };

  const { error } = await db
    .from("member_invites")
    .upsert(payload, { onConflict: "email" });

  if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "member_invite.upserted",
    entity_type: "member_invite",
    metadata: payload,
  });

  revalidatePath("/admin");
  redirect("/admin?message=Invite saved.");
}

export async function deleteInvite(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      email: z.email().trim().toLowerCase(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid invite.");

  const db = createAdminClient();
  const { error } = await db
    .from("member_invites")
    .delete()
    .eq("email", parsed.data.email);

  if (error) redirect(`/admin?message=${encodeURIComponent(error.message)}`);

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "member_invite.deleted",
    entity_type: "member_invite",
    metadata: { email: parsed.data.email },
  });

  revalidatePath("/admin");
  redirect("/admin?message=Invite removed.");
}

export async function resendInvite(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      email: z.email().trim().toLowerCase(),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid invite.");

  const db = createAdminClient();
  const { data: invite, error: inviteError } = await db
    .from("member_invites")
    .select("*")
    .eq("email", parsed.data.email)
    .maybeSingle<MemberInvite>();

  if (inviteError) redirect(`/admin?message=${encodeURIComponent(inviteError.message)}`);
  if (!invite) redirect("/admin?message=Invite not found.");

  const error = await sendMemberInviteEmail({
    appUrl: getSiteUrl(),
    invite,
  });

  await db.from("admin_audit_events").insert({
    actor_member_id: admin.id,
    action: "member_invite.resent",
    entity_type: "member_invite",
    metadata: { email: invite.email, error },
  });

  revalidatePath("/admin");

  if (error) {
    redirect(`/admin?message=${encodeURIComponent(error)}`);
  }

  redirect("/admin?message=Invitation sent.");
}
