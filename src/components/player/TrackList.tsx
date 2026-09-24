"use client";

import Image from "next/image";
import { useState } from "react";
import { Download, Loader2, Pause, Play } from "lucide-react";
import { usePlayerStore } from "@/lib/player/store";
import { formatTime } from "@/lib/player/format";
import { trackArtist, trackCover, trackDownloadFilename, trackTitle } from "@/lib/player/fallbacks";
import { downloadFile } from "@/lib/player/download";
import type { Player, Track } from "@/lib/player/types";

export default function TrackList({ player }: { player: Player }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const activeTrackIndex = usePlayerStore((s) => s.activeTrackIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownload = async (e: React.MouseEvent, track: Track) => {
    e.stopPropagation();
    e.preventDefault();
    if (downloadingId) return;
    setDownloadingId(track.id);
    try {
      await downloadFile(track.audio.url, trackDownloadFilename(track));
    } finally {
      setDownloadingId(null);
    }
  };

  const isActivePlayer = activePlayer?.id === player.id;

  if (player.tracks.length === 0) {
    return <p className="px-1 py-6 text-center text-sm text-white/40">No tracks yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {player.tracks.map((track, index) => {
        const active = isActivePlayer && index === activeTrackIndex;
        return (
          <li
            key={track.id}
            className={`group flex items-center gap-1 rounded-xl px-2 py-2 transition-colors ${
              active ? "bg-white/10" : "hover:bg-white/5"
            }`}
          >
            <button
              type="button"
              onClick={() => playTrack(player, index)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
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
            </button>
            <span className="shrink-0 text-[11px] tabular-nums text-white/30">{formatTime(track.durationSec ?? 0)}</span>
            {player.downloadEnabled && (
              <button
                type="button"
                onClick={(e) => handleDownload(e, track)}
                disabled={downloadingId === track.id}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                aria-label={`Download ${trackTitle(track)}`}
                title="Download"
              >
                {downloadingId === track.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
