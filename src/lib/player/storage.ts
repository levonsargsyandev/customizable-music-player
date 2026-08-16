import { promises as fs } from "fs";
import path from "path";
import type { ImageRef } from "./types";

export const STORAGE_ROOT = path.join(process.cwd(), "storage");
export const TMP_DIR = path.join(STORAGE_ROOT, "tmp");

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const SUPPORTED_IMAGE_MIME_TYPES = Object.keys(IMAGE_MIME_EXT);

function audioDir(playerId: string) {
  return path.join(STORAGE_ROOT, "audio", playerId);
}

function imageDir(scopeId: string) {
  return path.join(STORAGE_ROOT, "images", scopeId);
}

export function audioPath(playerId: string, trackId: string) {
  return path.join(audioDir(playerId), `${trackId}.mp3`);
}

export function audioUrl(playerId: string, trackId: string) {
  return `/api/files/audio/${playerId}/${trackId}.mp3`;
}

// `scopeId` is a player id for a player/track cover, or a user's uid for
// their profile logo.
export function imagePath(scopeId: string, imageId: string, ext: string) {
  return path.join(imageDir(scopeId), `${imageId}${ext}`);
}

export function imageUrl(scopeId: string, imageId: string, ext: string) {
  return `/api/files/images/${scopeId}/${imageId}${ext}`;
}

export async function ensureTmpDir() {
  await fs.mkdir(TMP_DIR, { recursive: true });
}

export async function deletePlayerFiles(playerId: string) {
  await fs.rm(audioDir(playerId), { recursive: true, force: true });
  await fs.rm(imageDir(playerId), { recursive: true, force: true });
}

export async function deleteTrackAudio(playerId: string, trackId: string) {
  await fs.rm(audioPath(playerId, trackId), { force: true });
}

export async function deleteImageByUrl(url: string) {
  if (!url.startsWith("/api/files/")) return;
  const relative = url.replace("/api/files/", "");
  const filePath = path.join(STORAGE_ROOT, relative);
  if (!filePath.startsWith(STORAGE_ROOT)) return;
  await fs.rm(filePath, { force: true });
}

// `scopeId` is a player id for a player/track cover, or a user's uid for
// their profile logo — either way it's just an opaque folder key under
// images/, so one function serves both without needing a separate
// "global" pseudo-scope.
export async function saveImage(scopeId: string, file: File): Promise<ImageRef> {
  const ext = IMAGE_MIME_EXT[file.type];
  if (!ext) {
    throw new Error(`Unsupported image type: ${file.type || "unknown"}`);
  }
  const imageId = crypto.randomUUID();
  const dest = imagePath(scopeId, imageId, ext);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, Buffer.from(await file.arrayBuffer()));
  return { url: imageUrl(scopeId, imageId, ext) };
}
