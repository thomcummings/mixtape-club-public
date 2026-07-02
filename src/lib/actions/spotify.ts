"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getRound } from "@/lib/data";
import { syncRoundPlaylist } from "@/lib/spotify";

export async function syncPlaylist(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({ round_id: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));

  if (!parsed.success) redirect("/admin?message=Invalid round.");

  const round = await getRound(parsed.data.round_id);
  if (!round) redirect("/admin?message=Round not found.");

  try {
    await syncRoundPlaylist({
      round,
      actorMemberId: admin.id,
      advanceToVoting: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Spotify sync failed.";
    redirect(`/admin?message=${encodeURIComponent(message)}`);
  }

  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath(`/rounds/${round.id}`);
  redirect("/admin?message=Playlist synced.");
}
