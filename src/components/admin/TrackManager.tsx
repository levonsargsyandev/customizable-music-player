"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2, UploadCloud } from "lucide-react";
import type { Player, Track } from "@/lib/player/types";
import { trackCover, trackTitle } from "@/lib/player/fallbacks";
import { formatTime } from "@/lib/player/format";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SUPPORTED_AUDIO_EXTENSIONS } from "@/lib/player/audioFormats";

interface UploadItem {
  filename: string;
  status: "uploading" | "processing" | "done" | "error";
  progress: number;
  error?: string;
}

// XMLHttpRequest, not fetch — fetch has no upload-progress event, and this
// PUT goes straight to Bunny (not through a Vercel function), so there's no
// size limit to work around here, only a progress bar to drive.
function uploadWithProgress(url: string, accessKey: string, file: File, onProgress: (pct: number) => void): Promise<void> {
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

function extOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(dot).toLowerCase() : "";
}

export default function TrackManager({ player }: { player: Player }) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [items, setItems] = useState<UploadItem[] | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const progress: UploadItem[] = list.map((f) => ({ filename: f.name, status: "uploading", progress: 0 }));
    setItems(progress);
    const update = (index: number, patch: Partial<UploadItem>) => {
      progress[index] = { ...progress[index], ...patch };
      setItems([...progress]);
    };

    // Sequential, not concurrent — each file uploads straight to Bunny
    // (bypassing Vercel's 4.5MB function body limit) then gets transcoded
    // server-side, one at a time. A bulk selection no longer risks one
    // oversized combined request; it's just several small ones in a row.
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      const ext = extOf(file.name);
      if (!SUPPORTED_AUDIO_EXTENSIONS.includes(ext)) {
        update(i, { status: "error", error: `Unsupported format: ${ext || "unknown"}` });
        continue;
      }

      try {
        const target = await fetch(`/api/players/${player.id}/tracks/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ext }),
        }).then((r) => r.json());
        if (target.error) throw new Error(target.error);

        await uploadWithProgress(target.uploadUrl, target.accessKey, file, (pct) => update(i, { progress: pct }));
        update(i, { status: "processing" });

        const result = await fetch(`/api/players/${player.id}/tracks/finalize`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploadId: target.uploadId, ext, originalFilename: file.name }),
        }).then((r) => r.json());
        if (!result.ok) throw new Error(result.error || "Failed to process track");

        update(i, { status: "done" });
      } catch (err) {
        update(i, { status: "error", error: (err as Error).message });
      }
    }

    router.refresh();
    setUploading(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          if (uploading) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (uploading) return;
          uploadFiles(e.dataTransfer.files);
        }}
        onClick={() => !uploading && fileInputRef.current?.click()}
        className={`flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center transition-colors ${
          uploading
            ? "cursor-not-allowed border-white/10 opacity-60"
            : `cursor-pointer ${dragOver ? "border-white/40 bg-white/10" : "border-white/15 hover:border-white/30"}`
        }`}
      >
        {uploading ? (
          <Loader2 className="h-6 w-6 animate-spin text-white/40" />
        ) : (
          <UploadCloud className="h-6 w-6 text-white/40" />
        )}
        <p className="text-sm text-white/70">
          {uploading ? "Uploading and transcoding…" : "Drop audio files here, or click to browse"}
        </p>
        <p className="text-xs text-white/30">MP3, WAV, WMA, AAC, M4A, FLAC, OGG, AIFF — auto-converted to MP3</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.wma,.aac,.m4a,.flac,.ogg,.aiff"
          multiple
          disabled={uploading}
          className="hidden"
          onChange={(e) => e.target.files && uploadFiles(e.target.files)}
        />
      </div>

      {items && (
        <ul className="flex flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
          {items.map((item, i) => (
            <li key={i} className={item.status === "error" ? "text-white/80" : "text-white/50"}>
              {item.status === "done" ? "✓" : item.status === "error" ? "✗" : "…"} {item.filename}
              {item.status === "uploading" && ` — uploading ${item.progress}%`}
              {item.status === "processing" && " — processing…"}
              {item.error ? ` — ${item.error}` : ""}
            </li>
          ))}
        </ul>
      )}

      <ul className="flex flex-col gap-1.5">
        {player.tracks.map((track) => (
          <TrackRow key={track.id} player={player} track={track} onChanged={() => router.refresh()} />
        ))}
        {player.tracks.length === 0 && <p className="py-4 text-center text-sm text-white/30">No tracks uploaded yet.</p>}
      </ul>
    </div>
  );
}

function TrackRow({ player, track, onChanged }: { player: Player; track: Track; onChanged: () => void }) {
  const [title, setTitle] = useState(track.title ?? "");
  const [artist, setArtist] = useState(track.artist ?? "");
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmDialog();

  const savePatch = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      await fetch(`/api/players/${player.id}/tracks/${track.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({ title: `Delete "${trackTitle(track)}"?`, confirmLabel: "Delete track" });
    if (!ok) return;
    setBusy(true);
    try {
      await fetch(`/api/players/${player.id}/tracks/${track.id}`, { method: "DELETE" });
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleCover = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("image", file);
      await fetch(`/api/players/${player.id}/tracks/${track.id}/cover`, { method: "POST", body: form });
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2.5 ${busy ? "opacity-60" : ""}`}>
      {dialog}
      <button
        type="button"
        onClick={() => player.kind === "mix" && coverInputRef.current?.click()}
        className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/5"
        title={player.kind === "mix" ? "Change track cover" : "Album cover applies to all tracks"}
      >
        <Image src={trackCover(track, player)} alt="" fill sizes="44px" className="object-cover" />
        {player.kind === "mix" && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <ImagePlus className="h-4 w-4 text-white" />
          </span>
        )}
      </button>
      {player.kind === "mix" && (
        <input
          ref={coverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleCover(e.target.files[0])}
        />
      )}

      <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 sm:grid-cols-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => savePatch({ title: title || null })}
          placeholder="Track title"
          className="min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-white placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-black focus:outline-none"
        />
        <input
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          onBlur={() => savePatch({ artist: artist || null })}
          placeholder="Artist name"
          className="min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-white/70 placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-black focus:outline-none"
        />
      </div>

      <span className="shrink-0 text-xs tabular-nums text-white/30">{formatTime(track.durationSec ?? 0)}</span>
      <button
        type="button"
        onClick={handleDelete}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/30 hover:bg-white/10 hover:text-white"
        aria-label="Delete track"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}
