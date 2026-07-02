"use client";

import { useState } from "react";
import {
  sendMagicLink,
  sendPasswordResetLink,
  signInWithPassword,
} from "@/lib/actions/auth";
import { Button } from "@/components/button";
import { Field, Input } from "@/components/forms";

type LoginMode = "magic" | "password";

export function LoginAuthForm() {
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<LoginMode>("magic");

  return (
    <div className="mt-6">
      <Field label="Email">
        <Input
          autoComplete="email"
          autoFocus
          name="login_email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
          type="email"
          value={email}
        />
      </Field>

      <div className="mt-4 grid grid-cols-2 rounded-lg border border-line-soft bg-surface-raised p-1">
        <button
          className={`h-9 rounded-md px-3 text-sm font-semibold transition duration-[var(--dur-fast)] ${
            mode === "magic"
              ? "bg-[image:var(--gradient-tape)] text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
          onClick={() => setMode("magic")}
          type="button"
        >
          Magic link
        </button>
        <button
          className={`h-9 rounded-md px-3 text-sm font-semibold transition duration-[var(--dur-fast)] ${
            mode === "password"
              ? "bg-[image:var(--gradient-tape)] text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
          onClick={() => setMode("password")}
          type="button"
        >
          Password
        </button>
      </div>

      {mode === "magic" ? (
        <form action={sendMagicLink} className="mt-5">
          <input name="email" readOnly type="hidden" value={email} />
          <Button className="w-full" disabled={!email.trim()}>
            Send magic link
          </Button>
        </form>
      ) : (
        <div className="mt-5 grid gap-4">
          <form action={signInWithPassword} className="grid gap-4">
            <input name="email" readOnly type="hidden" value={email} />
            <Field label="Password">
              <Input
                autoComplete="current-password"
                minLength={8}
                name="password"
                required
                type="password"
              />
            </Field>
            <Button className="w-full" disabled={!email.trim()}>
              Sign in
            </Button>
          </form>

          <details className="rounded-lg border border-line-soft bg-surface-raised p-3">
            <summary className="cursor-pointer text-sm font-medium text-muted">
              Forgot your password?
            </summary>
            <div className="mt-4 grid gap-3">
              <p className="text-sm leading-5 text-muted">
                We will email a reset link so you can choose a new password.
                First time here? Use the magic link above to sign in, then set a
                password from your account.
              </p>
              <form action={sendPasswordResetLink}>
                <input name="email" readOnly type="hidden" value={email} />
                <Button
                  className="w-full"
                  disabled={!email.trim()}
                  variant="secondary"
                >
                  Email password reset link
                </Button>
              </form>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
