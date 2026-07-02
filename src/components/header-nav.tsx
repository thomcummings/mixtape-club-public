"use client";

import {
  BarChart3,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/button";
import { ThemeToggle } from "@/components/theme-toggle";

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
};

function NavLink({
  href,
  label,
  icon,
  active,
}: NavItem) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition duration-[var(--dur-fast)] ${
        active
          ? "border border-line bg-surface-overlay text-foreground"
          : "text-muted hover:bg-surface-overlay hover:text-foreground"
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}

export function HeaderNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Closing on navigation keeps the mobile overflow menu from being the one
  // thing left open after the page underneath it has already changed.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const links: NavItem[] = [
    {
      href: "/",
      label: "Dashboard",
      active: pathname === "/" || pathname.startsWith("/rounds"),
      icon: <LayoutDashboard className="size-4" aria-hidden="true" />,
    },
    {
      href: "/analytics",
      label: "Analytics",
      active: pathname.startsWith("/analytics"),
      icon: <BarChart3 className="size-4" aria-hidden="true" />,
    },
    ...(isAdmin
      ? [
          {
            href: "/admin",
            label: "Admin",
            active: pathname.startsWith("/admin"),
            icon: <Settings className="size-4" aria-hidden="true" />,
          },
        ]
      : []),
    {
      href: "/password",
      label: "Password",
      active: pathname.startsWith("/password"),
      icon: <KeyRound className="size-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="flex items-center gap-1.5">
      {/* Full nav row: there's only room for every link, the theme toggle,
          and sign out side by side once the viewport is sm+. */}
      <div className="hidden items-center gap-1.5 sm:flex">
        {links.map((link) => (
          <NavLink key={link.href} {...link} />
        ))}
        <ThemeToggle />
        <form action={signOut}>
          <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
            <LogOut className="size-4" aria-hidden="true" />
          </Button>
        </form>
      </div>

      {/* Collapsed menu: on mobile, six icon buttons next to the wordmark
          forced the title to truncate. One trigger keeps the header to a
          single uncramped row. */}
      <div className="relative sm:hidden" ref={menuRef}>
        <Button
          aria-expanded={menuOpen}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => setMenuOpen((open) => !open)}
          size="icon"
          title="Menu"
          type="button"
          variant="ghost"
        >
          {menuOpen ? (
            <X className="size-4" aria-hidden="true" />
          ) : (
            <Menu className="size-4" aria-hidden="true" />
          )}
        </Button>
        {menuOpen ? (
          <div className="absolute right-0 top-full z-50 mt-2 w-52 rounded-xl border border-line bg-surface-raised p-1.5 shadow-lg">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={link.active ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition duration-[var(--dur-fast)] ${
                  link.active
                    ? "bg-surface-overlay text-foreground"
                    : "text-muted hover:bg-surface-overlay hover:text-foreground"
                }`}
              >
                {link.icon}
                {link.label}
              </Link>
            ))}
            <div className="mt-1 flex items-center justify-between gap-2 border-t border-line-soft px-3 pt-2.5">
              <span className="text-sm font-medium text-muted">Theme</span>
              <ThemeToggle />
            </div>
            <form action={signOut} className="mt-1">
              <button
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-muted transition duration-[var(--dur-fast)] hover:bg-surface-overlay hover:text-foreground"
                type="submit"
              >
                <LogOut className="size-4" aria-hidden="true" />
                Sign out
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
