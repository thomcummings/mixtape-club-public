import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { exchangeSpotifyCode, saveSpotifyConnection } from "@/lib/spotify";

export async function GET(request: Request) {
  const admin = await requireAdmin();
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const error = requestUrl.searchParams.get("error");
  const cookieStore = await cookies();
  const expectedState = cookieStore.get("spotify_oauth_state")?.value;
  cookieStore.delete("spotify_oauth_state");

  if (error) {
    return NextResponse.redirect(
      new URL(`/admin?message=${encodeURIComponent(error)}`, getAppUrl()),
    );
  }

  if (!code || !state || state !== expectedState) {
    return NextResponse.redirect(
      new URL("/admin?message=Spotify authorization state mismatch.", getAppUrl()),
    );
  }

  try {
    const token = await exchangeSpotifyCode(code);
    await saveSpotifyConnection({ connectedBy: admin.id, token });
    return NextResponse.redirect(
      new URL("/admin?message=Spotify connected.", getAppUrl()),
    );
  } catch (caught) {
    const message =
      caught instanceof Error ? caught.message : "Spotify connection failed.";
    return NextResponse.redirect(
      new URL(`/admin?message=${encodeURIComponent(message)}`, getAppUrl()),
    );
  }
}
