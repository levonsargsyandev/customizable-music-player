import "server-only";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { bunnyDelete, bunnyPut, publicUrl } from "./bunny";
import type { ImageRef } from "./types";

export const TMP_DIR = path.join(os.tmpdir(), "indyplayer");

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const SUPPORTED_IMAGE_MIME_TYPES = Object.keys(IMAGE_MIME_EXT);

export async function ensureTmpDir() {
  await fs.mkdir(TMP_DIR, { recursive: true });
}

async function uploadImage(key: string, file: File): Promise<ImageRef> {
  const ext = IMAGE_MIME_EXT[file.type];
  if (!ext) {
    throw new Error(`Unsupported image type: ${file.type || "unknown"}`);
  }
  const fullKey = `${key}${ext}`;
  await bunnyPut(fullKey, Buffer.from(await file.arrayBuffer()));
  return { url: publicUrl(fullKey) };
}

export function uploadLogo(uid: string, file: File): Promise<ImageRef> {
  return uploadImage(`users/${uid}/logo/${crypto.randomUUID()}`, file);
}

export function uploadPlayerCover(uid: string, playerId: string, file: File): Promise<ImageRef> {
  return uploadImage(`users/${uid}/players/${playerId}/cover/${crypto.randomUUID()}`, file);
}

export function uploadTrackCover(uid: string, playerId: string, trackId: string, file: File): Promise<ImageRef> {
  return uploadImage(`users/${uid}/players/${playerId}/tracks/${trackId}/cover/${crypto.randomUUID()}`, file);
}

export async function uploadTrackAudio(
  uid: string,
  playerId: string,
  trackId: string,
  localFilePath: string,
): Promise<{ url: string }> {
  const key = `users/${uid}/players/${playerId}/tracks/${trackId}.mp3`;
  await bunnyPut(key, await fs.readFile(localFilePath));
  return { url: publicUrl(key) };
}

// Recursive — also removes every track's audio and cover under this player.
export async function deletePlayerFiles(uid: string, playerId: string) {
  await bunnyDelete(`users/${uid}/players/${playerId}/`);
}

export async function deleteTrackAudio(uid: string, playerId: string, trackId: string) {
  await bunnyDelete(`users/${uid}/players/${playerId}/tracks/${trackId}.mp3`);
}

export async function deleteImageByUrl(url: string) {
  await bunnyDelete(new URL(url).pathname.slice(1));
}
