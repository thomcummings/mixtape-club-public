"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/button";
import { deleteRound } from "@/lib/actions/admin";

export function DeleteRoundForm({
  roundId,
  roundTitle,
  compact = false,
}: {
  roundId: string;
  roundTitle: string;
  compact?: boolean;
}) {
  return (
    <form
      action={deleteRound}
      onSubmit={(event) => {
        if (
          !window.confirm(
            `Delete "${roundTitle}" entirely? This removes its submissions, ballots, and email events from Mixtape Club.`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={roundId} />
      <Button
        className={compact ? "w-full min-w-0 whitespace-nowrap" : undefined}
        title="Delete round"
        variant="danger"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Delete
      </Button>
    </form>
  );
}
