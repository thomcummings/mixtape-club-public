import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { searchSpotifyTracks } from "@/lib/spotify";

export async function GET(request: Request) {
  await requireProfile();
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim();

  if (!query || query.length < 2) {
    return NextResponse.json({ tracks: [] });
  }

  try {
    const tracks = await searchSpotifyTracks(query);
    return NextResponse.json({ tracks });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Spotify search failed." },
      { status: 400 },
    );
  }
}
