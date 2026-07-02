import Image from "next/image";
import Link from "next/link";
import type { Profile } from "@/lib/domain";
import { Card } from "@/components/ui/card";
import { HeaderNav } from "@/components/header-nav";

export function AppShell({
  profile,
  children,
}: {
  profile: Profile;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-line-soft bg-surface/80 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-overlay shadow-sm ring-1 ring-line-soft">
              <Image
                alt=""
                aria-hidden="true"
                className="size-10 object-cover"
                height={40}
                priority
                src="/assets/needle-spark-icon.png"
                width={40}
              />
            </span>
            <span className="font-display block truncate text-2xl font-bold tracking-tight sm:text-3xl">
              Mixtape Club
            </span>
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden max-w-40 truncate text-sm font-medium text-muted md:block">
              {profile.display_name}
            </span>
            <HeaderNav isAdmin={profile.is_admin} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
  note,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
  /** Optional handwritten marker note — an analog "flash". */
  note?: string;
}) {
  return (
    <Card className="p-6">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{body}</p>
      {note ? (
        <p className="font-label mt-3 text-lg text-accent-2">{note}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}

export function Badge({
  children,
  className = "",
  dot = true,
}: {
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {dot ? (
        <span
          className="size-1.5 rounded-full bg-current"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </span>
  );
}
