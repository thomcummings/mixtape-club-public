import { CheckCircle2, CircleAlert } from "lucide-react";
import { getOptionalEnv, getSupabasePublicEnv } from "@/lib/env";

const serverKeys = [
  "SUPABASE_SECRET_KEY",
  "APP_SECRET_KEY",
  "SPOTIFY_CLIENT_ID",
  "SPOTIFY_CLIENT_SECRET",
  "SPOTIFY_REDIRECT_URI",
  "RESEND_API_KEY",
] as const;

export default function SetupPage() {
  const publicEnv = getSupabasePublicEnv();
  const checks = [
    {
      key: "NEXT_PUBLIC_SUPABASE_URL",
      ok: Boolean(publicEnv.url),
    },
    {
      key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      ok: Boolean(publicEnv.publishableKey),
    },
    ...serverKeys.map((key) => ({ key, ok: Boolean(getOptionalEnv(key)) })),
  ];

  return (
    <main className="min-h-screen bg-background px-4 py-10 text-foreground">
      <section className="mx-auto max-w-3xl rounded-xl border border-line-soft bg-surface p-6 shadow-md">
        <h1 className="text-2xl font-bold tracking-tight">Mixtape Club setup</h1>
        <div className="mt-6 grid gap-2">
          {checks.map((check) => (
            <div
              key={check.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-line-soft bg-surface-raised px-3 py-2"
            >
              <code className="min-w-0 break-all text-sm text-muted">{check.key}</code>
              {check.ok ? (
                <CheckCircle2
                  className="size-4 shrink-0 text-accent-2"
                  aria-label="Configured"
                />
              ) : (
                <CircleAlert
                  className="size-4 shrink-0 text-accent-3"
                  aria-label="Missing"
                />
              )}
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm leading-6 text-muted">
          Local secrets belong in `.env.local`. Vercel secrets should be set on
          the `mixtape-club` project for production, preview, and development as
          needed.
        </p>
      </section>
    </main>
  );
}
