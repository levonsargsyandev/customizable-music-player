"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Player } from "@/lib/player/types";
import { displayCover, displaySubtitle, displayTitle } from "@/lib/player/fallbacks";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import EmbedCodeButton from "./EmbedCodeButton";

export default function PlayersGrid({ players }: { players: Player[] }) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const handleDelete = async (player: Player) => {
    const ok = await confirm({
      title: `Delete "${displayTitle(player)}"?`,
      description: "This removes all its tracks and cannot be undone.",
      confirmLabel: "Delete player",
    });
    if (!ok) return;
    setDeletingId(player.id);
    try {
      const res = await fetch(`/api/players/${player.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete player");
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

  if (players.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/15 py-16 text-center">
        <p className="text-sm text-white/40">No players yet — create your first album or mix above.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {dialog}
      {players.map((player) => (
        <div
          key={player.id}
          className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:bg-white/[0.05]"
        >
          <Link href={`/players/${player.id}`} className="flex items-center gap-3">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl">
              <Image src={displayCover(player)} alt="" fill sizes="64px" className="object-cover" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-medium uppercase tracking-widest text-white/30">
                {player.kind === "album" ? "Album" : "Mix"}
              </p>
              <p className="truncate text-sm font-semibold text-white">{displayTitle(player)}</p>
              <p className="truncate text-xs text-white/40">{displaySubtitle(player)}</p>
              <p className="mt-0.5 text-xs text-white/30">
                {player.tracks.length} track{player.tracks.length === 1 ? "" : "s"}
              </p>
            </div>
          </Link>

          <div className="flex items-center justify-between">
            <EmbedCodeButton player={player} />
            <button
              type="button"
              onClick={() => handleDelete(player)}
              disabled={deletingId === player.id}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/30 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
              aria-label="Delete player"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
