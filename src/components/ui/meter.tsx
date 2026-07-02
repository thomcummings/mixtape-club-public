/**
 * VU-meter style budget bar for the voting form. Fills toward the goal and
 * snaps to a confident teal when exactly allocated; turns danger when over.
 */
export function Meter({
  value,
  max,
  className = "",
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const over = value > max;
  const exact = value === max;
  const fraction = max > 0 ? Math.min(1, value / max) : 0;

  const fillClass = over
    ? "bg-danger"
    : exact
      ? "bg-accent-2"
      : "bg-[image:var(--gradient-tape)]";

  return (
    <div
      className={`h-2.5 w-full overflow-hidden rounded-full bg-surface-overlay ${className}`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div
        className={`h-full rounded-full ${fillClass}`}
        style={{
          width: over ? "100%" : `${fraction * 100}%`,
          transition: "width var(--dur) var(--ease-out)",
        }}
      />
    </div>
  );
}
