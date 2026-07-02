import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const emailOtpTypes = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");
  const authError =
    requestUrl.searchParams.get("error_description") ||
    requestUrl.searchParams.get("error");
  const next = getSafeNextPath(requestUrl);

  if (authError) {
    return redirectToLogin(requestUrl, authError);
  }

  if (!tokenHash || !type || !emailOtpTypes.has(type)) {
    return redirectToLogin(requestUrl, "This sign-in link is invalid or expired.");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    return redirectToLogin(requestUrl, error.message);
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}

function getSafeNextPath(requestUrl: URL) {
  const requestedNext =
    requestUrl.searchParams.get("next") ||
    (requestUrl.searchParams.get("type") === "recovery" ? "/password" : "/");

  return requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/";
}

function redirectToLogin(requestUrl: URL, message: string) {
  return NextResponse.redirect(
    new URL(`/login?message=${encodeURIComponent(message)}`, requestUrl.origin),
  );
}
