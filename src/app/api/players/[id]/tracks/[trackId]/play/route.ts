import { NextRequest, NextResponse } from "next/server";
import { incrementTrackPlayCount } from "@/lib/player/db";

// Deliberately public/unauthenticated — called from the embedded player
// (see EmbedRoot.tsx), which anonymous listeners on a host site load with
// no IndyPlayerV2 session at all. Relies on the player/track ids being
// unguessable UUIDs, the same trust model getPlayerPublic already uses for
// reading an embedded player.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string; trackId: string }> }) {
  const { id, trackId } = await params;
  try {
    await incrementTrackPlayCount(id, trackId);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to record play" }, { status: 500 });
  }
}
