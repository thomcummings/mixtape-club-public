"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSiteUrl } from "@/lib/env";
import { createAdminClient, hasAdminClientEnv } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const emailSchema = z.object({
  email: z.email().trim().toLowerCase(),
});

const passwordSchema = emailSchema.extend({
  password: z.string().min(8, "Password must be at least 8 characters."),
});

const updatePasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirm_password: z.string().min(8),
  })
  .refine((values) => values.password === values.confirm_password, {
    message: "Passwords do not match.",
  });

async function requireInvitedEmail(email: string) {
  if (hasAdminClientEnv()) {
    const admin = createAdminClient();
    const { data: invite } = await admin
      .from("member_invites")
      .select("email")
      .eq("email", email)
      .maybeSingle();

    if (!invite) {
      redirect("/login?message=That email is not on the Mixtape Club list yet.");
    }
  }
}

export async function sendMagicLink(formData: FormData) {
  const parsed = emailSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    redirect("/login?message=Enter a valid email address.");
  }

  await requireInvitedEmail(parsed.data.email);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      emailRedirectTo: `${getSiteUrl()}/auth/callback`,
    },
  });

  if (error) {
    redirect(`/login?message=${encodeURIComponent(error.message)}`);
  }

  redirect("/login?message=Check your email for the magic link.");
}

export async function signInWithPassword(formData: FormData) {
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    redirect("/login?message=Enter your member email and password.");
  }

  await requireInvitedEmail(parsed.data.email);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    const message =
      error.message === "Invalid login credentials"
        ? "Password not recognised. Use “Forgot your password” to get a reset link, or sign in with a magic link."
        : error.message;
    redirect(`/login?message=${encodeURIComponent(message)}`);
  }

  redirect("/");
}

export async function sendPasswordResetLink(formData: FormData) {
  const parsed = emailSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    redirect("/login?message=Enter a valid email address.");
  }

  await requireInvitedEmail(parsed.data.email);

  // Use the dedicated recovery flow (distinct "Reset password" email template)
  // rather than a magic-link OTP, so members can tell a password reset apart
  // from a sign-in link. Recovery only applies to existing accounts; first-time
  // members sign in with a magic link, then set a password from /password.
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${getSiteUrl()}/auth/callback?next=/password`,
    },
  );

  if (error) {
    redirect(`/login?message=${encodeURIComponent(error.message)}`);
  }

  redirect("/login?message=Check your email for the password reset link.");
}

export async function updatePassword(formData: FormData) {
  const parsed = updatePasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    redirect(
      `/password?message=${encodeURIComponent(
        parsed.error.issues[0]?.message ?? "Password fields are invalid.",
      )}`,
    );
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    redirect("/login?message=Sign in before updating your password.");
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    redirect(`/password?message=${encodeURIComponent(error.message)}`);
  }

  redirect("/password?message=Password updated.");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
