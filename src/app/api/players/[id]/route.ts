import { NextRequest, NextResponse } from "next/server";
import { deletePlayer, getPlayer, updatePlayer } from "@/lib/player/db";
import { deletePlayerFiles } from "@/lib/player/storage";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const player = await getPlayer(id, user.uid);
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  return NextResponse.json({ player });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const patch: Record<string, unknown> = {};
  if ("title" in body) patch.title = typeof body.title === "string" ? body.title : null;
  if ("subtitle" in body) patch.subtitle = typeof body.subtitle === "string" ? body.subtitle : null;
  if ("kind" in body && (body.kind === "album" || body.kind === "mix")) patch.kind = body.kind;
  if ("downloadEnabled" in body) patch.downloadEnabled = Boolean(body.downloadEnabled);

  try {
    const player = await updatePlayer(id, user.uid, patch);
    return NextResponse.json({ player });
  } catch {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id } = await params;
  const removed = await deletePlayer(id, user.uid);
  if (!removed) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  await deletePlayerFiles(user.uid, id);
  return NextResponse.json({ ok: true });
}
