import { Save } from "lucide-react";
import { Button } from "@/components/button";
import { Field, Input, Select, Textarea } from "@/components/forms";
import { Card, SectionHeading } from "@/components/ui/card";
import { saveRound } from "@/lib/actions/admin";
import { ROUND_STATUSES, formatStatus, type Round } from "@/lib/domain";

export function RoundForm({
  round,
  defaultAfterRound,
  title = round ? "Edit round" : "Create round",
  submitLabel = round ? "Save changes" : "Save round",
}: {
  round?: Round;
  defaultAfterRound?: Round | null;
  title?: string;
  submitLabel?: string;
}) {
  const defaultStart = getDefaultStart(round, defaultAfterRound);
  const defaultOpen = toDatetimeLocal(
    round?.submission_opens_at
      ? new Date(round.submission_opens_at)
      : defaultStart,
  );
  const defaultSubmissionClose = toDatetimeLocal(
    round?.submission_closes_at
      ? new Date(round.submission_closes_at)
      : new Date(defaultStart.getTime() + 7 * 24 * 60 * 60 * 1000),
  );
  const defaultVotingClose = toDatetimeLocal(
    round?.voting_closes_at
      ? new Date(round.voting_closes_at)
      : new Date(defaultStart.getTime() + 14 * 24 * 60 * 60 * 1000),
  );

  return (
    <Card className="p-5 sm:p-6">
      <SectionHeading eyebrow={round ? "Edit" : "New round"} title={title} />
      <form action={saveRound} className="mt-4 grid gap-4">
        {round ? <input type="hidden" name="id" value={round.id} /> : null}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Title">
            <Input
              name="title"
              placeholder="Desert island bangers"
              defaultValue={round?.title}
              required
            />
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={round?.status ?? "queued"}>
              {ROUND_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {formatStatus(status)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Prompt">
          <Textarea
            name="prompt"
            placeholder="What should everyone submit?"
            defaultValue={round?.prompt}
            required
          />
        </Field>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Round starts">
            <Input
              name="submission_opens_at"
              type="datetime-local"
              defaultValue={defaultOpen}
              required
            />
          </Field>
          <Field label="Submission deadline">
            <Input
              name="submission_closes_at"
              type="datetime-local"
              defaultValue={defaultSubmissionClose}
              required
            />
          </Field>
          <Field label="Voting deadline">
            <Input
              name="voting_closes_at"
              type="datetime-local"
              defaultValue={defaultVotingClose}
              required
            />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Tracks per member">
            <Input
              name="max_submissions_per_member"
              type="number"
              min={1}
              max={20}
              defaultValue={round?.max_submissions_per_member ?? 5}
              required
            />
          </Field>
          <Field label="Points budget">
            <Input
              name="points_budget"
              type="number"
              min={1}
              max={100}
              defaultValue={round?.points_budget ?? 15}
              required
            />
          </Field>
        </div>
        <Button className="w-fit">
          <Save className="size-4" aria-hidden="true" />
          {submitLabel}
        </Button>
      </form>
    </Card>
  );
}

function getDefaultStart(round?: Round, defaultAfterRound?: Round | null) {
  if (round?.submission_opens_at) {
    return new Date(round.submission_opens_at);
  }

  if (defaultAfterRound?.voting_closes_at) {
    return new Date(
      new Date(defaultAfterRound.voting_closes_at).getTime() + 60 * 1000,
    );
  }

  return new Date();
}

function toDatetimeLocal(value: Date) {
  const offset = value.getTimezoneOffset();
  const local = new Date(value.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}
