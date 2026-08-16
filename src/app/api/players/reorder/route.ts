import { NextRequest, NextResponse } from "next/server";
import { reorderPlayers } from "@/lib/player/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.order) || !body.order.every((v: unknown) => typeof v === "string")) {
    return NextResponse.json({ error: "Body must be { order: string[] }" }, { status: 400 });
  }
  const players = await reorderPlayers(user.uid, body.order);
  return NextResponse.json({ players });
}
