import { NextRequest, NextResponse } from "next/server";
import { getPlayer } from "@/lib/player/db";
import { createStagingUploadTarget } from "@/lib/player/bunny";
import { SUPPORTED_UPLOAD_EXTENSIONS } from "@/lib/player/audioFormats";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id: playerId } = await params;
  const player = await getPlayer(playerId, user.uid);
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const ext = typeof body?.ext === "string" ? body.ext.toLowerCase() : "";
  if (!SUPPORTED_UPLOAD_EXTENSIONS.includes(ext)) {
    return NextResponse.json({ error: `Unsupported format: ${ext || "unknown"}` }, { status: 400 });
  }

  const { uploadId, uploadUrl, accessKey } = createStagingUploadTarget(user.uid, ext);
  return NextResponse.json({ uploadId, uploadUrl, accessKey });
}
