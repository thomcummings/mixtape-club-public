"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/env";
import { supabaseCookieOptions } from "@/lib/supabase/cookies";

export function createClient() {
  const { url, publishableKey } = getSupabasePublicEnv();

  if (!url || !publishableKey) {
    throw new Error("Supabase public environment variables are not configured.");
  }

  return createBrowserClient(url, publishableKey, {
    auth: {
      persistSession: true,
    },
    cookieOptions: supabaseCookieOptions,
  });
}
