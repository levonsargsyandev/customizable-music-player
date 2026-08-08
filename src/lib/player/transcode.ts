import ffmpegPath from "ffmpeg-static";
import ffmpeg from "fluent-ffmpeg";
import { parseFile } from "music-metadata";
import { promises as fs } from "fs";
import path from "path";

if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
}

export const SUPPORTED_AUDIO_EXTENSIONS = [
  ".mp3",
  ".wav",
  ".wma",
  ".aac",
  ".m4a",
  ".flac",
  ".ogg",
  ".aiff",
];

export interface TranscodeResult {
  durationSec: number;
  sizeBytes: number;
  bitrateKbps: number;
  tagTitle: string | null;
  tagArtist: string | null;
}

export async function transcodeToMp3(inputPath: string, outputPath: string): Promise<TranscodeResult> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .audioCodec("libmp3lame")
      .audioFrequency(44100)
      // VBR quality 2 ≈ 170-210kbps average, perceptually transparent —
      // shrinks large lossless/uncompressed sources without audible loss.
      .outputOptions(["-q:a", "2"])
      .format("mp3")
      .on("error", (err) => reject(new Error(`Transcode failed: ${err.message}`)))
      .on("end", () => resolve())
      .save(outputPath);
  });

  const stats = await fs.stat(outputPath);
  // ffmpeg carries source tags (ID3/Vorbis/etc.) into the transcoded file's
  // ID3v2 tag by default, so this same parse also recovers title/artist.
  const meta = await parseFile(outputPath);

  return {
    durationSec: Math.round(meta.format.duration ?? 0),
    sizeBytes: stats.size,
    bitrateKbps: Math.round((meta.format.bitrate ?? 0) / 1000),
    tagTitle: meta.common.title?.trim() || null,
    tagArtist: meta.common.artist?.trim() || null,
  };
}
