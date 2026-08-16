import { NextRequest, NextResponse } from "next/server";
import { getPlayer, updatePlayer } from "@/lib/player/db";
import { deleteImageByUrl, uploadPlayerCover } from "@/lib/player/storage";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const player = await getPlayer(id, user.uid);
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });

  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'image' file" }, { status: 400 });
  }

  let cover;
  try {
    cover = await uploadPlayerCover(user.uid, id, file);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const previousCover = player.cover?.url;
  const updated = await updatePlayer(id, user.uid, { cover });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const player = await getPlayer(id, user.uid);
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });

  const previousCover = player.cover?.url;
  const updated = await updatePlayer(id, user.uid, { cover: null });
  if (previousCover) await deleteImageByUrl(previousCover);

  return NextResponse.json({ player: updated });
}
