/**
 * Rank chip for leaderboard rows and results. Medals (gold/silver/bronze) for
 * the top three, a quiet numeric badge after that.
 */
const medals: Record<number, { ring: string; text: string; bg: string }> = {
  1: { ring: "border-accent-3/60", text: "text-accent-3", bg: "bg-accent-3/10" },
  2: { ring: "border-muted/50", text: "text-muted", bg: "bg-surface-overlay" },
  3: { ring: "border-accent/50", text: "text-accent", bg: "bg-accent/10" },
};

export function Rank({ position }: { position: number }) {
  const medal = medals[position];
  if (medal) {
    return (
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full border font-display text-base font-semibold ${medal.ring} ${medal.text} ${medal.bg}`}
      >
        {position}
      </span>
    );
  }
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full font-mono text-sm text-muted">
      {position}
    </span>
  );
}
