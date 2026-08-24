// Client-safe (no server-only imports) — shared by the manual upload
// dropzone and the mic recorder, which each drive their own separate
// progress UI around the same underlying upload-url -> PUT -> finalize
// sequence.
import { SUPPORTED_UPLOAD_EXTENSIONS } from "./audioFormats";

export function extOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(dot).toLowerCase() : "";
}

// XMLHttpRequest, not fetch — fetch has no upload-progress event, and this
// PUT goes straight to Bunny (not through a Vercel function), so there's no
// size limit to work around here, only a progress bar to drive.
function uploadWithProgress(url: string, accessKey: string, file: File | Blob, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("AccessKey", accessKey);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed: ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

export interface UploadTrackResult {
  ok: boolean;
  error?: string;
}

export async function uploadTrackFile(
  playerId: string,
  filename: string,
  file: File | Blob,
  onProgress: (pct: number) => void,
  onProcessingStart?: () => void,
): Promise<UploadTrackResult> {
  const ext = extOf(filename);
  if (!SUPPORTED_UPLOAD_EXTENSIONS.includes(ext)) {
    return { ok: false, error: `Unsupported format: ${ext || "unknown"}` };
  }

  try {
    const target = await fetch(`/api/players/${playerId}/tracks/upload-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ext }),
    }).then((r) => r.json());
    if (target.error) throw new Error(target.error);

    await uploadWithProgress(target.uploadUrl, target.accessKey, file, onProgress);
    onProcessingStart?.();

    const result = await fetch(`/api/players/${playerId}/tracks/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadId: target.uploadId, ext, originalFilename: filename }),
    }).then((r) => r.json());
    if (!result.ok) throw new Error(result.error || "Failed to process track");

    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
