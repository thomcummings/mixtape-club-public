"use client";

import { useEffect, useState } from "react";

function parts(target: number, now: number) {
  const diff = Math.max(0, target - now);
  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return { diff, days, hours, minutes };
}

/**
 * Live countdown to a deadline. Renders the largest two meaningful units
 * (e.g. "2d 6h", "6h 12m") and ticks every minute. Used on the dashboard hero
 * and round detail. Shows `closedLabel` once the deadline passes.
 */
export function Countdown({
  target,
  closedLabel = "Closed",
  className = "",
}: {
  target: string | null;
  closedLabel?: string;
  className?: string;
}) {
  const targetMs = target ? new Date(target).getTime() : NaN;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!Number.isFinite(targetMs)) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [targetMs]);

  if (!Number.isFinite(targetMs)) {
    return <span className={className}>—</span>;
  }

  const { diff, days, hours, minutes } = parts(targetMs, now);
  if (diff <= 0) {
    return <span className={className}>{closedLabel}</span>;
  }

  const label =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
        ? `${hours}h ${minutes}m`
        : `${minutes}m`;

  return (
    <span className={`font-mono tabular-nums ${className}`} suppressHydrationWarning>
      {label}
    </span>
  );
}
