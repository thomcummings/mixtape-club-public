import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const { nextUrl } = request;

  if (nextUrl.pathname === "/" && hasAuthSearchParams(nextUrl)) {
    const callbackUrl = nextUrl.clone();
    callbackUrl.pathname = nextUrl.searchParams.has("token_hash")
      ? "/auth/confirm"
      : "/auth/callback";
    return NextResponse.redirect(callbackUrl);
  }

  return updateSession(request);
}

function hasAuthSearchParams(url: URL) {
  return (
    url.searchParams.has("code") ||
    url.searchParams.has("token_hash") ||
    url.searchParams.has("error") ||
    url.searchParams.has("error_description")
  );
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
