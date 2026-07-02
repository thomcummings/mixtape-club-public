export const ROUND_STATUSES = [
  "draft",
  "queued",
  "submissions_open",
  "listening_voting",
  "revealed",
  "archived",
] as const;

export type RoundStatus = (typeof ROUND_STATUSES)[number];

export const EMAIL_EVENT_TYPES = [
  "round_opened",
  "submission_deadline_reminder",
  "voting_opened",
  "voting_deadline_reminder",
  "results_revealed",
] as const;

export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
  created_at: string;
  updated_at?: string;
};

export type MemberInvite = {
  email: string;
  display_name: string | null;
  is_admin: boolean;
  invited_by: string | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Round = {
  id: string;
  title: string;
  prompt: string;
  status: RoundStatus;
  submission_opens_at: string;
  submission_closes_at: string;
  voting_closes_at: string;
  max_submissions_per_member: number;
  points_budget: number;
  playlist_order_seed: string;
  spotify_playlist_id: string | null;
  spotify_playlist_url: string | null;
  spotify_snapshot_id: string | null;
  last_playlist_synced_at: string | null;
  last_playlist_sync_error: string | null;
  is_historical: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Submission = {
  id: string;
  round_id: string;
  member_id: string;
  position: number;
  spotify_track_id: string;
  spotify_track_uri: string;
  spotify_url: string;
  track_name: string;
  artist_names: string;
  album_name: string | null;
  artwork_url: string | null;
  duration_ms: number;
  playlist_position: number | null;
  confirmed_at: string | null;
  // Total points this song received in an imported (Music League) round. NULL for
  // live rounds (which score via vote_allocations) and for imported rounds where
  // no score was recorded.
  historical_points: number | null;
  created_at: string;
  updated_at: string;
};

export type Ballot = {
  id: string;
  round_id: string;
  member_id: string;
  submitted_at: string | null;
  updated_at: string;
};

export type VoteAllocation = {
  id: string;
  ballot_id: string;
  submission_id: string;
  points: number;
};

export type SpotifyConnection = {
  id: string;
  connected_by: string | null;
  spotify_user_id: string;
  display_name: string | null;
  scopes: string;
  is_active: boolean;
  connected_at: string;
  updated_at: string;
  token_expires_at: string | null;
};

export type EmailEvent = {
  id: string;
  round_id: string | null;
  recipient_member_id: string | null;
  type: EmailEventType;
  status: "queued" | "sent" | "failed";
  provider_message_id: string | null;
  error: string | null;
  sent_at: string | null;
  created_at: string;
};

export type SubmissionWithSubmitter = Submission & {
  submitter: Profile | null;
};

export type AllocationWithVoter = VoteAllocation & {
  voter: Profile | null;
  ballot_member_id: string;
};

export type TrackResult = SubmissionWithSubmitter & {
  total_points: number;
  allocations: AllocationWithVoter[];
};

export type LeaderboardRow = {
  profile: Profile;
  total_points: number;
  rounds_entered: number;
};

export function formatStatus(status: RoundStatus) {
  return {
    draft: "Draft",
    queued: "Queued",
    submissions_open: "Submissions open",
    listening_voting: "Listening and voting",
    revealed: "Revealed",
    archived: "Archived",
  }[status];
}

export function statusTone(status: RoundStatus) {
  return {
    draft: "border-line bg-surface-overlay text-muted",
    queued: "border-accent/40 bg-accent/10 text-accent",
    submissions_open: "border-accent-2/45 bg-accent-2/10 text-accent-2",
    listening_voting: "border-accent-3/45 bg-accent-3/10 text-accent-3",
    revealed: "border-accent/55 bg-accent/10 text-accent",
    archived: "border-line bg-surface-overlay text-muted",
  }[status];
}

export function isPastRound(round: Pick<Round, "status">) {
  return round.status === "revealed" || round.status === "archived";
}

export function isCurrentOrFutureRound(round: Pick<Round, "status">) {
  return !isPastRound(round);
}

export function nextActionForRound(
  round: Round,
  ownSubmissionCount: number,
  hasSubmittedBallot: boolean,
) {
  if (round.status === "submissions_open") {
    return ownSubmissionCount >= round.max_submissions_per_member
      ? "Submissions complete"
      : "Submit tracks";
  }

  if (round.status === "listening_voting") {
    return hasSubmittedBallot ? "Ballot submitted" : "Listen and vote";
  }

  if (round.status === "revealed" || round.status === "archived") {
    return "View results";
  }

  if (round.status === "queued") {
    return "Queued";
  }

  return "Waiting for round to open";
}

export function formatDateTime(value: string | null) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatDuration(durationMs: number) {
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
