import { NextRequest, NextResponse } from "next/server";
import { createPlayer, listPlayers } from "@/lib/player/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const players = await listPlayers(user.uid);
  return NextResponse.json({ players });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const kind = body?.kind;
  if (kind !== "album" && kind !== "mix") {
    return NextResponse.json({ error: "kind must be 'album' or 'mix'" }, { status: 400 });
  }
  const player = await createPlayer(user.uid, {
    kind,
    title: typeof body?.title === "string" ? body.title : null,
    subtitle: typeof body?.subtitle === "string" ? body.subtitle : null,
  });
  return NextResponse.json({ player }, { status: 201 });
}
