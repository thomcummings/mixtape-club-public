"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getProfiles, getRound } from "@/lib/data";
import { EMAIL_EVENT_TYPES } from "@/lib/domain";
import { sendLifecycleEmailToMembers } from "@/lib/email";

export async function sendRoundNotification(formData: FormData) {
  await requireAdmin();
  const parsed = z
    .object({
      round_id: z.string().uuid(),
      type: z.enum(EMAIL_EVENT_TYPES),
    })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid email request.");

  const [round, members] = await Promise.all([
    getRound(parsed.data.round_id),
    getProfiles(),
  ]);

  if (!round) redirect("/admin?message=Round not found.");

  await sendLifecycleEmailToMembers({
    members,
    round,
    type: parsed.data.type,
  });

  revalidatePath("/admin");
  redirect("/admin?message=Email job finished.");
}
