import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getOptionalEnv, getSupabasePublicEnv } from "@/lib/env";

export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  const secretKey =
    getOptionalEnv("SUPABASE_SECRET_KEY") ||
    getOptionalEnv("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !secretKey) {
    throw new Error(
      "Supabase admin access is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.",
    );
  }

  return createSupabaseClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function hasAdminClientEnv() {
  const { url } = getSupabasePublicEnv();
  return Boolean(
    url &&
      (getOptionalEnv("SUPABASE_SECRET_KEY") ||
        getOptionalEnv("SUPABASE_SERVICE_ROLE_KEY")),
  );
}
