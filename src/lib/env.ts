export function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

/**
 * The canonical, public-facing base URL for this deployment, with any trailing
 * slash removed. Use this for links embedded in emails: those are opened later,
 * possibly on another device, so they must always point at the canonical host
 * rather than whichever origin happened to issue the request.
 */
export function getSiteUrl() {
  return getAppUrl().replace(/\/+$/, "");
}

export function getSupabasePublicEnv() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function isSupabaseConfigured() {
  const { url, publishableKey } = getSupabasePublicEnv();
  return Boolean(url && publishableKey);
}

export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getOptionalEnv(name: string) {
  return process.env[name] || null;
}
