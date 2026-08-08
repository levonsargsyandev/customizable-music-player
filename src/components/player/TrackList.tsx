"use client";

import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { usePlayerStore } from "@/lib/player/store";
import { formatTime } from "@/lib/player/format";
import { trackArtist, trackCover, trackTitle } from "@/lib/player/fallbacks";
import type { Player } from "@/lib/player/types";

export default function TrackList({ player }: { player: Player }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const activeTrackIndex = usePlayerStore((s) => s.activeTrackIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);

  const isActivePlayer = activePlayer?.id === player.id;

  if (player.tracks.length === 0) {
    return <p className="px-1 py-6 text-center text-sm text-white/40">No tracks yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {player.tracks.map((track, index) => {
        const active = isActivePlayer && index === activeTrackIndex;
        return (
          <li key={track.id}>
            <button
              type="button"
              onClick={() => playTrack(player, index)}
              className={`group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors ${
                active ? "bg-white/10" : "hover:bg-white/5"
              }`}
            >
              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/5">
                <Image src={trackCover(track, player)} alt="" fill sizes="40px" className="object-cover" />
                <span
                  className={`absolute inset-0 flex items-center justify-center bg-black/50 transition-opacity ${
                    active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {active && isPlaying ? (
                    <Pause className="h-3.5 w-3.5 text-white" fill="currentColor" />
                  ) : (
                    <Play className="ml-0.5 h-3.5 w-3.5 text-white" fill="currentColor" />
                  )}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm ${active ? "text-white" : "text-white/80"}`}>{trackTitle(track)}</p>
                <p className="truncate text-xs text-white/40">{trackArtist(track, player)}</p>
              </div>
              <span className="shrink-0 text-[11px] tabular-nums text-white/30">
                {formatTime(track.durationSec ?? 0)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
