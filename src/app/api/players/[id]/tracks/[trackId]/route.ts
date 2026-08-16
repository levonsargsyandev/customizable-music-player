import { NextRequest, NextResponse } from "next/server";
import { deleteTrack, updateTrack } from "@/lib/player/db";
import { deleteImageByUrl, deleteTrackAudio } from "@/lib/player/storage";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id, trackId } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const patch: Record<string, unknown> = {};
  if ("title" in body) patch.title = typeof body.title === "string" ? body.title : null;
  if ("artist" in body) patch.artist = typeof body.artist === "string" ? body.artist : null;

  try {
    const player = await updateTrack(id, trackId, user.uid, patch);
    return NextResponse.json({ player });
  } catch {
    return NextResponse.json({ error: "Track not found" }, { status: 404 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id, trackId } = await params;
  try {
    const { player, track } = await deleteTrack(id, trackId, user.uid);
    if (!track) return NextResponse.json({ error: "Track not found" }, { status: 404 });
    await deleteTrackAudio(user.uid, id, trackId);
    if (track.cover?.url) await deleteImageByUrl(track.cover.url);
    return NextResponse.json({ player });
  } catch {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
}
