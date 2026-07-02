import Link from "next/link";

export type RoundView = "current" | "past";

export function normalizeRoundView(value?: string | null): RoundView {
  return value === "past" ? "past" : "current";
}

export function RoundViewTabs({
  active,
  basePath,
  currentCount,
  pastCount,
}: {
  active: RoundView;
  basePath: string;
  currentCount: number;
  pastCount: number;
}) {
  const items: Array<{
    id: RoundView;
    label: string;
    shortLabel: string;
    count: number;
    href: string;
  }> = [
    {
      id: "current",
      label: "Current and future",
      shortLabel: "Current",
      count: currentCount,
      href: basePath,
    },
    {
      id: "past",
      label: "Past",
      shortLabel: "Past",
      count: pastCount,
      href: `${basePath}?rounds=past`,
    },
  ];

  return (
    <div className="grid w-full grid-cols-2 gap-1 rounded-lg border border-line-soft bg-surface-raised p-1 sm:inline-grid sm:w-auto">
      {items.map((item) => {
        const isActive = active === item.id;

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium transition duration-[var(--dur-fast)] ${
              isActive
                ? "bg-surface-overlay text-foreground shadow-sm"
                : "text-muted hover:text-foreground"
            }`}
            href={item.href}
            key={item.id}
          >
            <span className="sm:hidden">{item.shortLabel}</span>
            <span className="hidden sm:inline">{item.label}</span>
            <span className="font-mono text-xs text-muted">{item.count}</span>
          </Link>
        );
      })}
    </div>
  );
}
