"use client";

import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/button";

export function ToastMessage({
  message,
  placement = "app",
}: {
  message?: string | null;
  placement?: "app" | "login";
}) {
  const [dismissedMessage, setDismissedMessage] = useState<string | null>(null);

  if (!message || dismissedMessage === message) return null;

  const isActionError =
    /(must|cannot|closed|invalid|failed|limit|already|not found|after)/i.test(
      message,
    );
  const Icon = isActionError ? AlertCircle : CheckCircle2;
  const placementStyle =
    placement === "login"
      ? { left: "50%", top: "1.25rem", transform: "translateX(-50%)" }
      : { right: "1rem", top: "5rem" };

  return (
    <div
      role={isActionError ? "alert" : "status"}
      style={placementStyle}
      className={`animate-scale-in fixed z-50 flex w-[min(calc(100vw-2rem),24rem)] items-start gap-3 rounded-xl border bg-surface/95 p-3 shadow-lg backdrop-blur-md ${
        isActionError
          ? "border-danger/55 text-danger"
          : "border-accent-2/55 text-accent-2"
      }`}
    >
      <span
        className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border ${
          isActionError ? "border-danger/35" : "border-accent-2/35"
        }`}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-sm font-semibold leading-5">{message}</p>
      <Button
        aria-label="Dismiss message"
        className="size-7 shrink-0 p-0"
        onClick={() => setDismissedMessage(message)}
        title="Dismiss message"
        type="button"
        variant="ghost"
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
