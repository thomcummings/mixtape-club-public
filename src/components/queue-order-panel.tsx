"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  Save,
} from "lucide-react";
import { Button } from "@/components/button";
import { reorderQueuedRounds } from "@/lib/actions/admin";
import { formatDateTime, type Round } from "@/lib/domain";

type QueueRound = Pick<
  Round,
  | "id"
  | "title"
  | "submission_opens_at"
  | "submission_closes_at"
  | "voting_closes_at"
>;

export function QueueOrderPanel({ rounds }: { rounds: QueueRound[] }) {
  const [items, setItems] = useState(rounds);
  const initialOrder = useMemo(() => rounds.map((round) => round.id).join(","), [rounds]);
  const currentOrder = items.map((round) => round.id).join(",");
  const hasChanged = currentOrder !== initialOrder;

  function moveItem(fromIndex: number, toIndex: number) {
    setItems((current) => {
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return current;
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function moveById(sourceId: string, targetId: string) {
    const fromIndex = items.findIndex((item) => item.id === sourceId);
    const toIndex = items.findIndex((item) => item.id === targetId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;
    moveItem(fromIndex, toIndex);
  }

  return (
    <section className="rounded-xl border border-line-soft bg-surface-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-tight">Queued order</h3>
          <p className="mt-1 text-sm text-muted">
            Dates are recalculated from top to bottom.
          </p>
        </div>
        <form action={reorderQueuedRounds}>
          <input
            type="hidden"
            name="ordered_ids"
            value={JSON.stringify(items.map((item) => item.id))}
          />
          <Button disabled={!hasChanged} variant="secondary">
            <Save className="size-4" aria-hidden="true" />
            Save order
          </Button>
        </form>
      </div>

      <div className="mt-4 grid gap-2">
        {items.map((round, index) => (
          <div
            aria-label={`${round.title} queue position ${index + 1}`}
            className="grid gap-3 rounded-lg border border-line-soft bg-surface p-3 transition hover:border-accent-2/60 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center"
            draggable
            key={round.id}
            onDragOver={(event) => event.preventDefault()}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", round.id);
            }}
            onDrop={(event) => {
              event.preventDefault();
              const sourceId = event.dataTransfer.getData("text/plain");
              moveById(sourceId, round.id);
            }}
          >
            <span className="hidden cursor-grab text-muted md:block">
              <GripVertical className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{round.title}</p>
              <p className="text-xs text-muted">
                Opens {formatDateTime(round.submission_opens_at)} · voting deadline{" "}
                {formatDateTime(round.voting_closes_at)}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                aria-label={`Move ${round.title} earlier`}
                disabled={index === 0}
                onClick={() => moveItem(index, index - 1)}
                title="Move earlier"
                type="button"
                variant="ghost"
              >
                <ChevronUp className="size-4" aria-hidden="true" />
              </Button>
              <Button
                aria-label={`Move ${round.title} later`}
                disabled={index === items.length - 1}
                onClick={() => moveItem(index, index + 1)}
                title="Move later"
                type="button"
                variant="ghost"
              >
                <ChevronDown className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
