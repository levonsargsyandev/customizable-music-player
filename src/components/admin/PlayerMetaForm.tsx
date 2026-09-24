"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, Trash2 } from "lucide-react";
import type { Player } from "@/lib/player/types";
import { displayCover } from "@/lib/player/fallbacks";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import EmbedCodeButton from "./EmbedCodeButton";

export default function PlayerMetaForm({ player, locked }: { player: Player; locked?: boolean }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(player.title ?? "");
  const [subtitle, setSubtitle] = useState(player.subtitle ?? "");
  const [busy, setBusy] = useState(false);
  const disabled = locked || busy;

  const savePatch = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      await fetch(`/api/players/${player.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCover = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("image", file);
      await fetch(`/api/players/${player.id}/cover`, { method: "POST", body: form });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePlayer = async () => {
    if (disabled) return;
    const ok = await confirm({
      title: "Delete this player?",
      description: "All its tracks and cover art will be removed. This cannot be undone.",
      confirmLabel: "Delete player",
    });
    if (!ok) return;
    await fetch(`/api/players/${player.id}`, { method: "DELETE" });
    router.push("/players");
  };

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      <Link href="/players" className="flex w-fit items-center gap-1.5 text-sm text-white/40 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All players
      </Link>

      <div className={`flex flex-wrap items-start gap-4 ${disabled ? "opacity-60" : ""}`}>
        <button
          type="button"
          onClick={() => !disabled && coverInputRef.current?.click()}
          disabled={disabled}
          className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-white/5 disabled:cursor-not-allowed"
          title="Change cover"
        >
          <Image src={displayCover(player)} alt="" fill sizes="96px" className="object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <ImagePlus className="h-5 w-5 text-white" />
          </span>
        </button>
        <input
          ref={coverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleCover(e.target.files[0])}
        />

        <div className="flex min-w-[220px] flex-1 flex-col gap-2">
          <p className="text-[10px] font-medium uppercase tracking-widest text-white/30">
            {player.kind === "album" ? "Album" : "Mix / Playlist"}
          </p>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => savePatch({ title: title || null })}
            placeholder={player.kind === "album" ? "Album title" : "Playlist title"}
            disabled={disabled}
            className="rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-semibold text-white placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-white/5 focus:outline-none disabled:cursor-not-allowed"
          />
          <input
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            onBlur={() => savePatch({ subtitle: subtitle || null })}
            placeholder={player.kind === "album" ? "Artist name" : "Description"}
            disabled={disabled}
            className="rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm text-white/60 placeholder:text-white/30 hover:border-white/10 focus:border-white/30 focus:bg-white/5 focus:outline-none disabled:cursor-not-allowed"
          />
        </div>

        <div className="flex items-center gap-2">
          <EmbedCodeButton player={player} />
          <button
            type="button"
            onClick={handleDeletePlayer}
            disabled={disabled}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/30 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Delete player"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        className={`flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 ${disabled ? "opacity-60" : ""}`}
      >
        <div>
          <p className="text-sm text-white">Allow downloads</p>
          <p className="text-xs text-white/40">Adds a download button next to every track, including in embeds.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={player.downloadEnabled}
          aria-label="Allow downloads"
          disabled={disabled}
          onClick={() => savePatch({ downloadEnabled: !player.downloadEnabled })}
          className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed ${
            player.downloadEnabled ? "bg-emerald-500" : "bg-white/15"
          }`}
        >
          <span
            className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
              player.downloadEnabled ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>
    </div>
  );
}
