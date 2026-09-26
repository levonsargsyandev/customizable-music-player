import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { addTrack, getPlayer } from "@/lib/player/db";
import { deleteStaging, fetchStaging } from "@/lib/player/bunny";
import { ensureTmpDir, TMP_DIR, uploadTrackAudio } from "@/lib/player/storage";
import { SUPPORTED_UPLOAD_EXTENSIONS } from "@/lib/player/audioFormats";
import { transcodeToMp3 } from "@/lib/player/transcode";
import type { Track } from "@/lib/player/types";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

// fs + ffmpeg require the Node.js runtime, not the Edge runtime.
export const runtime = "nodejs";
// Default function duration is too tight for transcoding a long video's
// audio track (or a long lossless audio source) end to end in one
// invocation — 60s is a safe ceiling across plan tiers. Very long sources
// can still exceed this; there's no attempt to support arbitrary length.
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "");
  const cleaned = base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || filename;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const { id: playerId } = await params;
  const player = await getPlayer(playerId, user.uid);
  if (!player) return NextResponse.json({ error: "Player not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const uploadId = body?.uploadId;
  const ext = typeof body?.ext === "string" ? body.ext.toLowerCase() : "";
  const originalFilename = typeof body?.originalFilename === "string" ? body.originalFilename : "track";

  if (typeof uploadId !== "string" || !UUID_RE.test(uploadId)) {
    return NextResponse.json({ ok: false, error: "Invalid uploadId" }, { status: 400 });
  }
  if (!SUPPORTED_UPLOAD_EXTENSIONS.includes(ext)) {
    return NextResponse.json({ ok: false, error: `Unsupported format: ${ext || "unknown"}` }, { status: 400 });
  }

  await ensureTmpDir();
  const tmpIn = path.join(TMP_DIR, `${uploadId}-in${ext}`);
  const tmpOut = path.join(TMP_DIR, `${uploadId}-out.mp3`);

  try {
    const raw = await fetchStaging(user.uid, uploadId, ext);
    await fs.writeFile(tmpIn, raw);

    const { durationSec, sizeBytes, bitrateKbps, tagTitle, tagArtist } = await transcodeToMp3(tmpIn, tmpOut);
    const { url } = await uploadTrackAudio(user.uid, playerId, uploadId, tmpOut);

    const now = new Date().toISOString();
    const track: Track = {
      id: uploadId,
      title: tagTitle ?? titleFromFilename(originalFilename),
      artist: tagArtist,
      order: player.tracks.length,
      durationSec,
      playCount: 0,
      cover: null,
      createdAt: now,
      updatedAt: now,
      audio: {
        originalFilename,
        mimeType: "audio/mpeg",
        url,
        sizeBytes,
        bitrateKbps,
      },
    };
    await addTrack(playerId, user.uid, track);

    return NextResponse.json({ ok: true, track });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  } finally {
    await fs.rm(tmpIn, { force: true });
    await fs.rm(tmpOut, { force: true });
    await deleteStaging(user.uid, uploadId, ext).catch(() => {});
  }
}
