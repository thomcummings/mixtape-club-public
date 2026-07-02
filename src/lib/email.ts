import "server-only";

import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { getOptionalEnv, getSiteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EmailEventType, MemberInvite, Profile, Round } from "@/lib/domain";
import {
  RoundLifecycleEmail,
  notificationSubject,
} from "@/emails/round-lifecycle";

let resendClient: Resend | null = null;

function getResend() {
  const apiKey = getOptionalEnv("RESEND_API_KEY");
  if (!apiKey) return null;
  resendClient ??= new Resend(apiKey);
  return resendClient;
}

export async function sendLifecycleEmail({
  recipient,
  round,
  type,
}: {
  recipient: Profile;
  round: Round;
  type: EmailEventType;
}) {
  const db = createAdminClient();
  const resend = getResend();

  if (!resend) {
    await db.from("email_events").insert({
      round_id: round.id,
      recipient_member_id: recipient.id,
      type,
      status: "failed",
      error: "RESEND_API_KEY is not configured.",
    });
    return;
  }

  const { data, error } = await resend.emails.send(
    {
      from: getOptionalEnv("RESEND_FROM") || "Mixtape Club <mixtape-club@example.com>",
      to: recipient.email,
      subject: notificationSubject(type, round),
      react: RoundLifecycleEmail({
        appUrl: getSiteUrl(),
        round,
        type,
        recipientName: recipient.display_name,
      }),
    },
    {
      headers: {
        // Stable per (round, recipient, type) so an accidental retry — e.g. a
        // cron re-run on the same day — does not send a duplicate email.
        "Idempotency-Key": `${round.id}:${recipient.id}:${type}`,
      },
    },
  );

  if (error) {
    logger.error("Lifecycle email send failed", {
      roundId: round.id,
      recipientId: recipient.id,
      type,
      error,
    });
  }

  await db.from("email_events").insert({
    round_id: round.id,
    recipient_member_id: recipient.id,
    type,
    status: error ? "failed" : "sent",
    provider_message_id: data?.id ?? null,
    error: error ? JSON.stringify(error) : null,
    sent_at: error ? null : new Date().toISOString(),
  });
}

export async function sendLifecycleEmailToMembers({
  members,
  round,
  type,
}: {
  members: Profile[];
  round: Round;
  type: EmailEventType;
}) {
  for (const member of members) {
    await sendLifecycleEmail({ recipient: member, round, type });
  }
}

export async function sendMemberInviteEmail({
  appUrl,
  invite,
}: {
  appUrl: string;
  invite: Pick<MemberInvite, "email" | "display_name">;
}) {
  const resend = getResend();

  if (!resend) {
    return "RESEND_API_KEY is not configured.";
  }

  try {
    const { error } = await resend.emails.send(
      {
        from: getOptionalEnv("RESEND_FROM") || "Mixtape Club <mixtape-club@example.com>",
        to: invite.email,
        subject: "You have been invited to Mixtape Club",
        html: memberInviteHtml({
          appUrl,
          displayName: invite.display_name,
        }),
        text: memberInviteText({
          appUrl,
          displayName: invite.display_name,
        }),
      },
      {
        headers: {
          // Resending an invite is an explicit, intentional action, so each
          // send gets a fresh key rather than being deduplicated.
          "Idempotency-Key": `member-invite:${invite.email}:${randomUUID()}`,
        },
      },
    );

    if (error) {
      logger.error("Invite email send failed", { email: invite.email, error });
    }

    return error ? JSON.stringify(error) : null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invitation email failed.";
  }
}

function memberInviteText({
  appUrl,
  displayName,
}: {
  appUrl: string;
  displayName: string | null;
}) {
  return [
    `Hi ${displayName ?? "there"},`,
    "",
    "You have been invited to Mixtape Club.",
    "Sign in with a magic link, or create a password from the login screen.",
    "",
    `${appUrl}/login`,
  ].join("\n");
}

function memberInviteHtml({
  appUrl,
  displayName,
}: {
  appUrl: string;
  displayName: string | null;
}) {
  const safeAppUrl = escapeHtml(appUrl);
  const safeName = escapeHtml(displayName ?? "there");

  return `<!doctype html>
<html>
  <body style="margin:0;background:#f7edda;color:#151419;font-family:Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:36px 20px;">
      <p style="color:#1f908a;font-size:13px;font-weight:700;margin:0 0 12px;">Mixtape Club</p>
      <div style="background:#fffaf0;border:1px solid #dfd0bd;border-radius:8px;padding:28px;">
        <h1 style="color:#151419;font-size:30px;line-height:34px;margin:0 0 18px;">You are on the list</h1>
        <p style="color:#3d352f;font-size:16px;line-height:24px;margin:0 0 12px;">Hi ${safeName},</p>
        <p style="color:#3d352f;font-size:16px;line-height:24px;margin:0 0 20px;">You have been invited to Mixtape Club. Sign in with a magic link, or create a password from the login screen.</p>
        <a href="${safeAppUrl}/login" style="background:#df5f4f;border-radius:6px;color:#ffffff;display:inline-block;font-size:14px;font-weight:700;padding:12px 16px;text-decoration:none;">Open Mixtape Club</a>
      </div>
    </div>
  </body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
