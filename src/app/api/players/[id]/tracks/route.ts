import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { addTrack, getPlayer } from "@/lib/player/db";
import { ensureTmpDir, TMP_DIR, uploadTrackAudio } from "@/lib/player/storage";
import { SUPPORTED_AUDIO_EXTENSIONS, transcodeToMp3 } from "@/lib/player/transcode";
import type { Track } from "@/lib/player/types";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

// fs + ffmpeg require the Node.js runtime, not the Edge runtime.
export const runtime = "nodejs";

interface UploadResult {
  filename: string;
  ok: boolean;
  error?: string;
}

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

  const form = await req.formData();
  const files = form.getAll("audio").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "No 'audio' files provided" }, { status: 400 });
  }

  await ensureTmpDir();
  const results: UploadResult[] = [];
  let trackCount = player.tracks.length;

  for (const file of files) {
    const ext = path.extname(file.name).toLowerCase();
    if (!SUPPORTED_AUDIO_EXTENSIONS.includes(ext)) {
      results.push({ filename: file.name, ok: false, error: `Unsupported format: ${ext || "unknown"}` });
      continue;
    }

    const trackId = crypto.randomUUID();
    const tmpIn = path.join(TMP_DIR, `${trackId}-in${ext}`);
    const tmpOut = path.join(TMP_DIR, `${trackId}-out.mp3`);

    try {
      await fs.writeFile(tmpIn, Buffer.from(await file.arrayBuffer()));
      const { durationSec, sizeBytes, bitrateKbps, tagTitle, tagArtist } = await transcodeToMp3(tmpIn, tmpOut);
      const { url } = await uploadTrackAudio(user.uid, playerId, trackId, tmpOut);

      const now = new Date().toISOString();
      const track: Track = {
        id: trackId,
        title: tagTitle ?? titleFromFilename(file.name),
        artist: tagArtist,
        order: trackCount++,
        durationSec,
        cover: null,
        createdAt: now,
        updatedAt: now,
        audio: {
          originalFilename: file.name,
          mimeType: "audio/mpeg",
          url,
          sizeBytes,
          bitrateKbps,
        },
      };
      await addTrack(playerId, user.uid, track);
      results.push({ filename: file.name, ok: true });
    } catch (err) {
      results.push({ filename: file.name, ok: false, error: (err as Error).message });
    } finally {
      await fs.rm(tmpIn, { force: true });
      await fs.rm(tmpOut, { force: true });
    }
  }

  const updated = await getPlayer(playerId, user.uid);
  return NextResponse.json({ player: updated, results });
}
