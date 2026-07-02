import type { CookieOptionsWithName } from "@supabase/ssr";

export const supabaseCookieOptions = {
  path: "/",
  sameSite: "lax",
  maxAge: 400 * 24 * 60 * 60,
} satisfies CookieOptionsWithName;
