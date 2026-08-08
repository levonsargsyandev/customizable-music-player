"use client";

import { useState } from "react";
import Link from "next/link";
import { Monitor, Smartphone } from "lucide-react";
import type { Player } from "@/lib/player/types";
import PlayerView from "@/components/player/PlayerView";
import PlayerSelect from "./PlayerSelect";

type ViewMode = "mobile" | "web";

export default function PreviewClient({ players, logoUrl }: { players: Player[]; logoUrl?: string | null }) {
  const [selectedId, setSelectedId] = useState(players[0]?.id ?? "");
  const [view, setView] = useState<ViewMode>("web");
  const selected = players.find((p) => p.id === selectedId) ?? null;

  if (players.length === 0) {
    return (
      <p className="text-sm text-white/40">
        No players yet.{" "}
        <Link href="/players" className="underline hover:text-white">
          Create one
        </Link>{" "}
        first.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3">
        <PlayerSelect players={players} selectedId={selectedId} onChange={setSelectedId} />

        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => setView("web")}
            aria-pressed={view === "web"}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors ${
              view === "web" ? "bg-white text-black" : "text-white/50 hover:text-white"
            }`}
          >
            <Monitor className="h-3.5 w-3.5" /> Web
          </button>
          <button
            type="button"
            onClick={() => setView("mobile")}
            aria-pressed={view === "mobile"}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors ${
              view === "mobile" ? "bg-white text-black" : "text-white/50 hover:text-white"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" /> Mobile
          </button>
        </div>
      </div>

      <p className="max-w-md text-center text-xs text-white/40">
        This is exactly what gets embedded elsewhere — read-only playback only. Hit the pin button, then navigate to{" "}
        <Link href="/players" className="underline hover:text-white">
          Players
        </Link>{" "}
        and back — playback should never restart.
      </p>

      {selected && (
        <div
          className={`flex justify-center @container transition-[max-width] duration-300 ${
            view === "mobile" ? "w-full max-w-sm" : "w-full max-w-3xl"
          }`}
        >
          <PlayerView player={selected} logoUrl={logoUrl} />
        </div>
      )}
    </div>
  );
}
