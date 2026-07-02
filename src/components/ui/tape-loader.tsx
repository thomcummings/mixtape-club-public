/**
 * Spinning cassette-reel loader — the themed replacement for generic spinners.
 * Used for Spotify search and playlist sync. Pure SVG/CSS; the reels stop
 * spinning automatically under `prefers-reduced-motion` (global guard).
 */
export function TapeLoader({
  size = 28,
  className = "",
  label,
}: {
  size?: number;
  className?: string;
  label?: string;
}) {
  const reel = (cx: number) => (
    <g
      className="origin-center animate-tape-spin"
      style={{ transformOrigin: `${cx}px 12px` }}
    >
      <circle cx={cx} cy={12} r={4.5} fill="none" stroke="currentColor" strokeWidth={1.4} opacity={0.5} />
      <circle cx={cx} cy={12} r={1.4} fill="currentColor" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <line
          key={deg}
          x1={cx}
          y1={12}
          x2={cx + 4.2 * Math.cos((deg * Math.PI) / 180)}
          y2={12 + 4.2 * Math.sin((deg * Math.PI) / 180)}
          stroke="currentColor"
          strokeWidth={0.9}
          opacity={0.5}
        />
      ))}
    </g>
  );

  return (
    <span
      className={`inline-flex items-center gap-2 text-accent ${className}`}
      role="status"
      aria-live="polite"
    >
      <svg
        width={size}
        height={size * (24 / 36)}
        viewBox="0 0 36 24"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x={1}
          y={1}
          width={34}
          height={22}
          rx={4}
          stroke="currentColor"
          strokeWidth={1.4}
          opacity={0.6}
        />
        {reel(12)}
        {reel(24)}
      </svg>
      {label ? <span className="text-sm text-muted">{label}</span> : null}
    </span>
  );
}
