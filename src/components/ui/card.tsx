import type { ElementType, ReactNode } from "react";

type CardProps = {
  children: ReactNode;
  className?: string;
  /** Raise elevation + soft glow for hero/active surfaces. */
  hero?: boolean;
  /** Add film-grain texture (hero surfaces only). */
  grain?: boolean;
  as?: ElementType;
};

/**
 * The one card shape for the whole app. Replaces the repeated
 * `rounded-lg border border-line bg-panel p-6` literal so surfaces read as
 * stacked physical objects rather than outlined boxes.
 */
export function Card({
  children,
  className = "",
  hero = false,
  grain = false,
  as,
}: CardProps) {
  const Tag = as ?? "section";
  const base = hero
    ? "relative overflow-hidden rounded-xl border border-line-soft bg-surface-raised shadow-lg"
    : "rounded-xl border border-line-soft bg-surface shadow-md";
  return (
    <Tag className={`${base} ${grain ? "grain" : ""} ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * Section title with an optional eyebrow label and trailing action slot.
 */
export function SectionHeading({
  title,
  eyebrow,
  action,
  className = "",
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <p className="font-label text-base leading-none text-accent-2">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      </div>
      {action ?? null}
    </div>
  );
}
