import { NextRequest, NextResponse } from "next/server";
import { createPlayer, listPlayers } from "@/lib/player/db";

export async function GET() {
  const players = await listPlayers();
  return NextResponse.json({ players });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const kind = body?.kind;
  if (kind !== "album" && kind !== "mix") {
    return NextResponse.json({ error: "kind must be 'album' or 'mix'" }, { status: 400 });
  }
  const player = await createPlayer({
    kind,
    title: typeof body?.title === "string" ? body.title : null,
    subtitle: typeof body?.subtitle === "string" ? body.subtitle : null,
  });
  return NextResponse.json({ player }, { status: 201 });
}
