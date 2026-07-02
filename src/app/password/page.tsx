import { ArrowLeft, KeyRound } from "lucide-react";
import { Button, LinkButton } from "@/components/button";
import { Field, Input } from "@/components/forms";
import { AppShell } from "@/components/shell";
import { ToastMessage } from "@/components/toast-message";
import { updatePassword } from "@/lib/actions/auth";
import { requireProfile } from "@/lib/auth";

export default async function PasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const [{ message }, profile] = await Promise.all([
    searchParams,
    requireProfile(),
  ]);

  return (
    <AppShell profile={profile}>
      <ToastMessage message={message} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Password</h1>
          <p className="mt-1 text-sm text-muted">
            Set the password for your Mixtape Club login.
          </p>
        </div>
        <LinkButton href="/" variant="secondary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Dashboard
        </LinkButton>
      </div>

      <section className="max-w-md rounded-xl border border-line-soft bg-surface p-5 shadow-md sm:p-6">
        <form action={updatePassword} className="grid gap-4">
          <Field label="New password">
            <Input
              autoComplete="new-password"
              minLength={8}
              name="password"
              required
              type="password"
            />
          </Field>
          <Field label="Confirm password">
            <Input
              autoComplete="new-password"
              minLength={8}
              name="confirm_password"
              required
              type="password"
            />
          </Field>
          <Button>
            <KeyRound className="size-4" aria-hidden="true" />
            Update password
          </Button>
        </form>
      </section>
    </AppShell>
  );
}
