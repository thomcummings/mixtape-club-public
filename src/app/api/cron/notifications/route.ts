import { NextResponse } from "next/server";
import { getOptionalEnv } from "@/lib/env";
import { advanceRoundStatuses, getProfiles, getRounds } from "@/lib/data";
import { sendLifecycleEmailToMembers } from "@/lib/email";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const secret = getOptionalEnv("CRON_SECRET");

  if (!secret) {
    // Fail closed in production rather than exposing an unauthenticated endpoint
    // that sends emails. In development the secret is optional for convenience.
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "CRON_SECRET is not configured." },
        { status: 500 },
      );
    }
  } else {
    const authorization = request.headers.get("authorization");
    if (authorization !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Persist any deadline-based transitions (and their Spotify playlist sync)
  // before reading, so reminders reflect the true phase even if no member has
  // visited the app since a deadline lapsed.
  await advanceRoundStatuses();

  const [rounds, members] = await Promise.all([getRounds(), getProfiles()]);
  const now = Date.now();
  let jobs = 0;

  for (const round of rounds) {
    const submissionCloseDelta =
      new Date(round.submission_closes_at).getTime() - now;
    const votingCloseDelta = new Date(round.voting_closes_at).getTime() - now;

    if (round.status === "submissions_open" && isWithinDay(submissionCloseDelta)) {
      await sendLifecycleEmailToMembers({
        members,
        round,
        type: "submission_deadline_reminder",
      });
      jobs += 1;
    }

    if (round.status === "listening_voting" && isWithinDay(votingCloseDelta)) {
      await sendLifecycleEmailToMembers({
        members,
        round,
        type: "voting_deadline_reminder",
      });
      jobs += 1;
    }
  }

  return NextResponse.json({ jobs });
}

function isWithinDay(delta: number) {
  return delta > 0 && delta <= DAY_MS;
}
