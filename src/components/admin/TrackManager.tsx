"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { GripVertical, ImagePlus, Loader2, Trash2, UploadCloud } from "lucide-react";
import type { Player, Track } from "@/lib/player/types";
import { trackCover, trackTitle } from "@/lib/player/fallbacks";
import { formatCount, formatTime } from "@/lib/player/format";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { uploadTrackFile } from "@/lib/player/uploadTrack";
import AudioRecorder from "./AudioRecorder";

// "Untitled", then "Untitled 1", "Untitled 2", ... — skipping whichever of
// those names is already taken, so re-recording after a rename or delete
// reuses the lowest free slot instead of just counting up forever.
// `reserved` covers names just handed off to a recording upload that
// haven't landed in `tracks` yet (router.refresh() doesn't resolve
// synchronously — see the reservedTitlesRef usage below), so two
// recordings started back-to-back don't both land as "Untitled".
function nextUntitledName(tracks: Track[], reserved: ReadonlySet<string> = new Set()): string {
  const titles = new Set(tracks.map((t) => (t.title ?? "").trim()));
  for (const name of reserved) titles.add(name);
  if (!titles.has("Untitled")) return "Untitled";
  let n = 1;
  while (titles.has(`Untitled ${n}`)) n++;
  return `Untitled ${n}`;
}

interface UploadItem {
  filename: string;
  status: "uploading" | "processing" | "done" | "error";
  progress: number;
  error?: string;
}

export default function TrackManager({
  player,
  onRecordingActiveChange,
}: {
  player: Player;
  // Lets the parent page lock its own controls (e.g. "Delete player") for
  // the same record-then-save span this component already locks its own
  // dropzone/track-row controls for — a recording mid-save racing a
  // player deletion would leave an orphaned file in Bunny with nowhere to
  // attach the finished track.
  onRecordingActiveChange?: (active: boolean) => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [items, setItems] = useState<UploadItem[] | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [recordingActive, setRecordingActive] = useState(false);
  // Names handed to a recording upload that may not be reflected in
  // `player.tracks` yet (see nextUntitledName above). Never cleared —
  // growth is a handful of short strings per recording made in a single
  // session, not worth the complexity of reconciling it against props.
  const reservedTitlesRef = useRef<Set<string>>(new Set());

  // Local copy so a drag-and-drop reorder can update the list instantly
  // instead of waiting on the reorder request + router.refresh() round
  // trip. Re-synced whenever the server's own track order changes (a
  // fresh upload/delete/recording, or this same reorder's own refresh).
  const [orderedTracks, setOrderedTracks] = useState(player.tracks);
  useEffect(() => setOrderedTracks(player.tracks), [player.tracks]);
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);

  // Fires continuously as the dragged row passes over another one — moves
  // it to that slot right away (the rest of the list shifts to make room),
  // instead of only computing the new order once on drop. This is what
  // makes it read as a live swap rather than a ghost floating over a
  // static list.
  const handleRowDragOver = (overIndex: number) => {
    if (!draggedTrackId) return;
    setOrderedTracks((current) => {
      const fromIndex = current.findIndex((t) => t.id === draggedTrackId);
      if (fromIndex === -1 || fromIndex === overIndex) return current;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(overIndex, 0, moved);
      return next;
    });
  };

  // Always fires when the drag gesture ends, whether or not it was
  // released over a valid drop target — by then `orderedTracks` already
  // reflects wherever it was last dragged over, so this just persists it.
  const persistTrackOrder = async () => {
    setDraggedTrackId(null);
    const ids = orderedTracks.map((t) => t.id);
    if (ids.join() === player.tracks.map((t) => t.id).join()) return; // nothing actually moved
    try {
      await fetch(`/api/players/${player.id}/tracks/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: ids }),
      });
    } finally {
      // Reconciles with the server's authoritative order either way — if
      // the request failed, this corrects the optimistic update above.
      router.refresh();
    }
  };

  const uploadFiles = async (files: FileList | File[]) => {
    if (uploading) return;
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
      const result = await uploadTrackFile(
        player.id,
        file.name,
        file,
        (pct) => update(i, { status: "uploading", progress: pct }),
        () => update(i, { status: "processing" }),
      );
      if (result.ok) {
        update(i, { status: "done" });
      } else {
        update(i, { status: "error", error: result.error });
      }
    }

    router.refresh();
    setUploading(false);
  };

  const dropzoneDisabled = uploading || recordingActive;

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          if (dropzoneDisabled) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (dropzoneDisabled) return;
          uploadFiles(e.dataTransfer.files);
        }}
        onClick={() => !dropzoneDisabled && fileInputRef.current?.click()}
        className={`flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center transition-colors ${
          dropzoneDisabled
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
          {uploading ? "Uploading and transcoding…" : "Drop audio or video files here, or click to browse"}
        </p>
        <p className="text-xs text-white/30">
          MP3, WAV, WMA, AAC, M4A, FLAC, OGG, AIFF, or a video file — auto-converted to MP3 (video's audio track only)
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,video/*,.mp3,.wav,.wma,.aac,.m4a,.flac,.ogg,.aiff,.mp4,.mov,.m4v,.avi,.mkv,.wmv,.webm"
          multiple
          disabled={dropzoneDisabled}
          className="hidden"
          onChange={(e) => e.target.files && uploadFiles(e.target.files)}
        />
      </div>

      <AudioRecorder
        playerId={player.id}
        suggestedTitle={nextUntitledName(player.tracks, reservedTitlesRef.current)}
        disabled={uploading}
        onActiveChange={(active, title) => {
          if (active && title) reservedTitlesRef.current.add(title);
          setRecordingActive(active);
          onRecordingActiveChange?.(active);
        }}
        onSaved={() => router.refresh()}
      />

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
        {orderedTracks.map((track, index) => (
          <TrackRow
            key={track.id}
            player={player}
            track={track}
            locked={recordingActive}
            onChanged={() => router.refresh()}
            isDragging={draggedTrackId === track.id}
            onDragStart={() => setDraggedTrackId(track.id)}
            onDragOver={() => handleRowDragOver(index)}
            onDragEnd={persistTrackOrder}
          />
        ))}
        {orderedTracks.length === 0 && <p className="py-4 text-center text-sm text-white/30">No tracks uploaded yet.</p>}
      </ul>
    </div>
  );
}

function TrackRow({
  player,
  track,
  locked,
  onChanged,
  isDragging,
  onDragStart,
  onDragOver,
  onDragEnd,
}: {
  player: Player;
  track: Track;
  locked?: boolean;
  onChanged: () => void;
  isDragging: boolean;
  onDragStart: () => void;
  onDragOver: () => void;
  onDragEnd: () => void;
}) {
  const [title, setTitle] = useState(track.title ?? "");
  const [artist, setArtist] = useState(track.artist ?? "");
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmDialog();
  const disabled = locked || busy;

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
    <li
      // The whole row is the drag source (not just the handle below) —
      // native drag-and-drop lets the title/artist <input>s keep normal
      // click-to-place-cursor/text-selection behavior regardless, since
      // form controls capture that mousedown before it's read as a drag.
      // Desktop-only: HTML5 drag events don't fire for touch gestures.
      draggable={!disabled}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", track.id); // required for Firefox to allow the drag at all
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onDragOver();
      }}
      onDrop={(e) => e.preventDefault()}
      onDragEnd={onDragEnd}
      className={`flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${disabled ? "opacity-60" : ""} ${
        isDragging ? "border-white/30 bg-white/[0.06]" : "border-white/10 bg-white/[0.02]"
      }`}
    >
      {dialog}
      <GripVertical
        className={`h-4 w-4 shrink-0 text-white/20 ${disabled ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing"}`}
        aria-hidden
      />
      <button
        type="button"
        onClick={() => !disabled && player.kind === "mix" && coverInputRef.current?.click()}
        disabled={disabled}
        className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/5 disabled:cursor-not-allowed"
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
          disabled={disabled}
          className="min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-white placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-black focus:outline-none disabled:cursor-not-allowed"
        />
        <input
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          onBlur={() => savePatch({ artist: artist || null })}
          placeholder="Artist name"
          disabled={disabled}
          className="min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-white/70 placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-black focus:outline-none disabled:cursor-not-allowed"
        />
      </div>

      <span className="hidden shrink-0 text-xs text-white/30 sm:inline">{formatCount(track.playCount ?? 0)} plays</span>
      <span className="shrink-0 text-xs tabular-nums text-white/30">{formatTime(track.durationSec ?? 0)}</span>
      <button
        type="button"
        onClick={handleDelete}
        disabled={disabled}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/30 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Delete track"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}
