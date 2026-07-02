import Image from "next/image";
import { LoginAuthForm } from "@/components/login-auth-form";
import { ToastMessage } from "@/components/toast-message";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const { message } = await searchParams;

  return (
    <main
      className="grid min-h-screen place-items-center overflow-hidden bg-background bg-cover bg-center px-4 py-10 text-foreground"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(16, 15, 19, 0.18), rgba(16, 15, 19, 0.58))",
      }}
    >
      <ToastMessage message={message} placement="login" />

      <section className="grain animate-rise relative w-full max-w-md overflow-hidden rounded-xl border border-line-soft bg-surface/90 p-6 shadow-lg backdrop-blur-md sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-[image:var(--gradient-warm)] opacity-20 blur-3xl"
        />
        <div className="relative flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-overlay shadow-sm ring-1 ring-line-soft">
            <Image
              alt=""
              aria-hidden="true"
              className="size-11 object-cover"
              height={44}
              priority
              src="/assets/needle-spark-icon.png"
              width={44}
            />
          </span>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Mixtape Club
            </h1>
            <p className="font-label text-base text-accent-2">
              Sign in with your member email.
            </p>
          </div>
        </div>

        <div className="relative">
          <LoginAuthForm />
        </div>
      </section>
    </main>
  );
}
