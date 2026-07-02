"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { redirectWithMessage } from "@/lib/actions/redirect";
import { createAdminClient } from "@/lib/supabase/admin";
import { advanceRoundStatuses, getRound, getSubmissions } from "@/lib/data";
import type { Submission } from "@/lib/domain";

const trackSchema = z.object({
  round_id: z.string().uuid(),
  spotify_track_id: z.string().min(1),
  spotify_track_uri: z.string().min(1),
  spotify_url: z.string().url(),
  track_name: z.string().min(1),
  artist_names: z.string().min(1),
  album_name: z.string().optional(),
  artwork_url: z.string().url().nullable().optional().or(z.literal("")),
  duration_ms: z.coerce.number().int().min(0),
});

const selectedTrackSchema = trackSchema.omit({ round_id: true });

export type SaveDraftResult = { error?: string };

// Auto-saves a single picked track as an unconfirmed draft submission so a
// member's in-progress selection survives reloads and devices. Returns an error
// string for inline display rather than redirecting, keeping the add flow inline.
export async function saveDraftSubmission(formData: FormData): Promise<SaveDraftResult> {
  const profile = await requireProfile();
  const roundId = z.string().uuid().safeParse(formData.get("round_id"));
  if (!roundId.success) return { error: "Invalid round." };

  let track: z.infer<typeof selectedTrackSchema>;
  try {
    const parsed = selectedTrackSchema.safeParse(
      JSON.parse(String(formData.get("track") ?? "null")),
    );
    if (!parsed.success) throw new Error("Invalid track.");
    track = parsed.data;
  } catch {
    return { error: "Invalid track selection." };
  }

  const round = await getRound(roundId.data);
  if (!round || round.status !== "submissions_open") {
    return { error: "Submissions are closed." };
  }

  const db = createAdminClient();
  const { data: existing, error: existingError } = await db
    .from("submissions")
    .select("position")
    .eq("round_id", round.id)
    .eq("member_id", profile.id)
    .order("position", { ascending: false })
    .returns<Array<Pick<Submission, "position">>>();

  if (existingError) return { error: existingError.message };

  if ((existing?.length ?? 0) >= round.max_submissions_per_member) {
    return { error: "Submission limit reached." };
  }

  const nextPosition = (existing?.[0]?.position ?? 0) + 1;
  const { error } = await db.from("submissions").insert({
    ...track,
    round_id: round.id,
    member_id: profile.id,
    album_name: track.album_name || null,
    artwork_url: track.artwork_url || null,
    position: nextPosition,
    confirmed_at: null,
  });

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "That track is already in this round."
          : error.message,
    };
  }

  revalidatePath("/");
  revalidatePath(`/rounds/${round.id}`);
  return {};
}

// Finalizes a member's saved drafts for the round. Picks stay editable while
// submissions are open, so confirming simply stamps the not-yet-counted drafts.
export async function confirmSubmissions(formData: FormData) {
  const profile = await requireProfile();
  const roundId = z.string().uuid().safeParse(formData.get("round_id"));
  if (!roundId.success) redirectWithMessage("/", "Invalid round.");

  const round = await getRound(roundId.data);
  if (!round || round.status !== "submissions_open") {
    redirectWithMessage(`/rounds/${roundId.data}`, "Submissions are closed.");
  }

  const db = createAdminClient();
  const { data: confirmed, error } = await db
    .from("submissions")
    .update({ confirmed_at: new Date().toISOString() })
    .eq("round_id", round.id)
    .eq("member_id", profile.id)
    .is("confirmed_at", null)
    .select("id");

  if (error) {
    redirectWithMessage(`/rounds/${round.id}`, error.message);
  }

  if ((confirmed?.length ?? 0) === 0) {
    redirectWithMessage(`/rounds/${round.id}`, "Add at least one track before confirming.");
  }

  await advanceRoundStatuses();
  const updatedRound = await getRound(round.id);

  revalidatePath("/");
  revalidatePath(`/rounds/${round.id}`);
  redirectWithMessage(
    `/rounds/${round.id}`,
    updatedRound?.status === "listening_voting"
      ? "Submissions confirmed. Everyone is in, so voting is open."
      : "Submissions confirmed.",
  );
}

export async function deleteSubmission(formData: FormData) {
  const profile = await requireProfile();
  const parsed = z
    .object({ id: z.string().uuid(), round_id: z.string().uuid() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/");

  const round = await getRound(parsed.data.round_id);
  if (!round || round.status !== "submissions_open") {
    redirect(`/rounds/${parsed.data.round_id}?message=Submissions are closed.`);
  }

  const db = createAdminClient();
  const { error } = await db
    .from("submissions")
    .delete()
    .eq("id", parsed.data.id)
    .eq("member_id", profile.id);

  if (error) {
    redirectWithMessage(`/rounds/${round.id}`, error.message);
  }

  revalidatePath("/");
  revalidatePath(`/rounds/${round.id}`);
  redirect(`/rounds/${round.id}?message=Submission removed.`);
}

export async function submitBallot(formData: FormData) {
  const profile = await requireProfile();
  const roundId = z.string().uuid().parse(formData.get("round_id"));
  const round = await getRound(roundId);
  if (!round || round.status !== "listening_voting") {
    redirect(`/rounds/${roundId}?message=Voting is closed.`);
  }

  const submissions = await getSubmissions(round.id);
  const ownSubmissionIds = new Set(
    submissions.filter((row) => row.member_id === profile.id).map((row) => row.id),
  );
  const allocations = submissions
    .map((submission) => {
      const points = Number(formData.get(`points_${submission.id}`) ?? 0);
      return {
        submission_id: submission.id,
        points: Number.isFinite(points) ? Math.trunc(points) : 0,
      };
    })
    .filter((row) => row.points > 0);

  if (allocations.some((row) => ownSubmissionIds.has(row.submission_id))) {
    redirect(`/rounds/${round.id}?message=You cannot vote for your own tracks.`);
  }

  const total = allocations.reduce((sum, row) => sum + row.points, 0);
  if (total !== round.points_budget) {
    redirectWithMessage(
      `/rounds/${round.id}`,
      `Your ballot must allocate exactly ${round.points_budget} points.`,
    );
  }

  // Replace the ballot and its allocations atomically (single transaction with
  // a row lock on the round) so a partial failure cannot leave a finalized
  // ballot with no votes.
  const db = createAdminClient();
  const { error: ballotError } = await db.rpc("submit_ballot", {
    p_round_id: round.id,
    p_member_id: profile.id,
    p_allocations: allocations,
  });

  if (ballotError) {
    redirectWithMessage(`/rounds/${round.id}`, ballotError.message);
  }

  await advanceRoundStatuses();
  const updatedRound = await getRound(round.id);

  revalidatePath("/");
  revalidatePath(`/rounds/${round.id}`);
  redirectWithMessage(
    `/rounds/${round.id}`,
    updatedRound?.status === "revealed"
      ? "Ballot submitted. Everyone has voted, so results are revealed."
      : "Ballot submitted.",
  );
}
