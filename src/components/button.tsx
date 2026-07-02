import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "icon";

type ButtonProps = ComponentPropsWithoutRef<"button"> & {
  variant?: Variant;
  size?: Size;
};

const base =
  "inline-flex select-none items-center justify-center gap-2 rounded-lg font-semibold shadow-sm transition duration-[var(--dur-fast)] ease-[var(--ease-out)] outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  icon: "size-10 p-0 text-sm",
};

const variants: Record<Variant, string> = {
  primary:
    "bg-[image:var(--gradient-tape)] text-white shadow-md hover:brightness-105 hover:shadow-[var(--glow-accent)]",
  secondary:
    "border border-line bg-surface-raised text-foreground hover:border-accent-2/60 hover:bg-surface-overlay",
  ghost: "shadow-none text-muted hover:bg-surface-overlay hover:text-foreground",
  danger:
    "border border-danger/40 bg-danger/10 text-danger shadow-none hover:bg-danger/20",
};

export function Button({
  className = "",
  variant = "primary",
  size = "md",
  ...props
}: ButtonProps) {
  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function LinkButton({
  href,
  children,
  variant = "primary",
  size = "md",
  className = "",
  target,
  rel,
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  target?: string;
  rel?: string;
}) {
  return (
    <Link
      href={href}
      target={target}
      rel={rel}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
    >
      {children}
    </Link>
  );
}
