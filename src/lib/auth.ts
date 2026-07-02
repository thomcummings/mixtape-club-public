import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminClient, hasAdminClientEnv } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import type { Profile } from "@/lib/domain";

export type AuthContext =
  | { configured: false; user: null; profile: null }
  | { configured: true; user: null; profile: null }
  | { configured: true; user: { id: string; email?: string }; profile: Profile };

export const getAuthContext = cache(async (): Promise<AuthContext> => {
  if (!isSupabaseConfigured()) {
    return { configured: false, user: null, profile: null };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;

  if (error || !userId) {
    return { configured: true, user: null, profile: null };
  }

  const db = hasAdminClientEnv() ? createAdminClient() : supabase;
  const { data: profile } = await db
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle<Profile>();

  if (!profile) {
    return { configured: true, user: null, profile: null };
  }

  return {
    configured: true,
    user: {
      id: userId,
      email:
        typeof data.claims.email === "string" ? data.claims.email : undefined,
    },
    profile,
  };
});

export async function requireProfile() {
  const context = await getAuthContext();

  if (!context.configured) {
    redirect("/setup");
  }

  if (!context.profile) {
    redirect("/login");
  }

  return context.profile;
}

export async function requireAdmin() {
  const profile = await requireProfile();

  if (!profile.is_admin) {
    redirect("/");
  }

  return profile;
}
