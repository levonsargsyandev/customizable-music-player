import { NextRequest, NextResponse } from "next/server";
import { reorderPlayers } from "@/lib/player/db";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.order) || !body.order.every((v: unknown) => typeof v === "string")) {
    return NextResponse.json({ error: "Body must be { order: string[] }" }, { status: 400 });
  }
  const players = await reorderPlayers(body.order);
  return NextResponse.json({ players });
}
