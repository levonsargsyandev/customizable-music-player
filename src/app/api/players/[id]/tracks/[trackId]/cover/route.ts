import { NextRequest, NextResponse } from "next/server";
import { getPlayer, updateTrack } from "@/lib/player/db";
import { deleteImageByUrl, saveImage } from "@/lib/player/storage";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const { id, trackId } = await params;
  const player = await getPlayer(id);
  const track = player?.tracks.find((t) => t.id === trackId);
  if (!player || !track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'image' file" }, { status: 400 });
  }

  let cover;
  try {
    cover = await saveImage(id, file);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const previousCover = track.cover?.url;
  const updated = await updateTrack(id, trackId, { cover });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> },
) {
  const { id, trackId } = await params;
  const player = await getPlayer(id);
  const track = player?.tracks.find((t) => t.id === trackId);
  if (!player || !track) return NextResponse.json({ error: "Track not found" }, { status: 404 });

  const previousCover = track.cover?.url;
  const updated = await updateTrack(id, trackId, { cover: null });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}
