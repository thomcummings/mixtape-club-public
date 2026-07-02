import type { ComponentPropsWithoutRef, ReactNode } from "react";

const fieldBase =
  "rounded-lg border border-line bg-surface px-3 text-sm text-foreground shadow-sm outline-none transition duration-[var(--dur-fast)] placeholder:text-muted focus:border-accent-2 focus:ring-2 focus:ring-accent-2/30";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      {children}
    </label>
  );
}

export function Input(props: ComponentPropsWithoutRef<"input">) {
  return (
    <input
      {...props}
      className={`h-10 ${fieldBase} ${props.className ?? ""}`}
    />
  );
}

export function Textarea(props: ComponentPropsWithoutRef<"textarea">) {
  return (
    <textarea
      {...props}
      className={`min-h-24 py-2 ${fieldBase} ${props.className ?? ""}`}
    />
  );
}

export function Select(props: ComponentPropsWithoutRef<"select">) {
  return (
    <select
      {...props}
      className={`h-10 ${fieldBase} ${props.className ?? ""}`}
    />
  );
}
