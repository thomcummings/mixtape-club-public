/**
 * Circular progress ring — used on the dashboard hero for "your submissions".
 * Renders a value/max as a sweeping arc with the count in the middle.
 */
export function ProgressRing({
  value,
  max,
  size = 64,
  stroke = 6,
  label,
}: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const safeMax = Math.max(1, max);
  const fraction = Math.min(1, Math.max(0, value / safeMax));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - fraction);
  const complete = value >= max && max > 0;

  return (
    <div
      className="relative inline-grid place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-line"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={complete ? "stroke-accent-2" : "stroke-accent"}
          style={{ transition: "stroke-dashoffset var(--dur-slow) var(--ease-out)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-none">
        <span className="font-display text-lg font-semibold">
          {value}
          <span className="text-muted">/{max}</span>
        </span>
      </div>
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
