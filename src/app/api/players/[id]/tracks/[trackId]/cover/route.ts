import { NextRequest, NextResponse } from "next/server";
import { getPlayer, updateTrack } from "@/lib/player/db";
import { deleteImageByUrl, uploadTrackCover } from "@/lib/player/storage";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id, trackId } = await params;
  const player = await getPlayer(id, user.uid);
  const track = player?.tracks.find((t) => t.id === trackId);
  if (!player || !track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'image' file" }, { status: 400 });
  }

  let cover;
  try {
    cover = await uploadTrackCover(user.uid, id, trackId, file);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const previousCover = track.cover?.url;
  const updated = await updateTrack(id, trackId, user.uid, { cover });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id, trackId } = await params;
  const player = await getPlayer(id, user.uid);
  const track = player?.tracks.find((t) => t.id === trackId);
  if (!player || !track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  const previousCover = track.cover?.url;
  const updated = await updateTrack(id, trackId, user.uid, { cover: null });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}
