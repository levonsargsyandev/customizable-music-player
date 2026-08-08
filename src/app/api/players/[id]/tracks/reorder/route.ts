import { NextRequest, NextResponse } from "next/server";
import { reorderTracks } from "@/lib/player/db";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.order) || !body.order.every((v: unknown) => typeof v === "string")) {
    return NextResponse.json({ error: "Body must be { order: string[] }" }, { status: 400 });
  }
  try {
    const player = await reorderTracks(id, body.order);
    return NextResponse.json({ player });
  } catch {
    return NextResponse.json({ error: "Player not found" }, { status: 404 });
  }
}
