"use client";

import { useState } from "react";
import { Download, Loader2, Pause, PictureInPicture2, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { usePlayerStore } from "@/lib/player/store";
import { formatTime } from "@/lib/player/format";
import { trackDownloadFilename } from "@/lib/player/fallbacks";
import { downloadFile } from "@/lib/player/download";
import type { Player } from "@/lib/player/types";
import EqControls from "./EqControls";

function VolumeIcon({ volume }: { volume: number }) {
  if (volume === 0) return <VolumeX className="h-4 w-4" />;
  if (volume < 0.5) return <Volume1 className="h-4 w-4" />;
  return <Volume2 className="h-4 w-4" />;
}

export default function TransportControls({ player, showPin = true }: { player: Player; showPin?: boolean }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const activeTrackIndex = usePlayerStore((s) => s.activeTrackIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const globalDuration = usePlayerStore((s) => s.duration);
  const volume = usePlayerStore((s) => s.volume);
  const pinned = usePlayerStore((s) => s.pinned);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const seek = usePlayerStore((s) => s.seek);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const setPinned = usePlayerStore((s) => s.setPinned);

  const isActive = activePlayer?.id === player.id;
  const displayIndex = isActive ? activeTrackIndex : 0;
  const playingNow = isActive && isPlaying;
  const time = isActive ? currentTime : 0;
  const duration = isActive ? globalDuration : player.tracks[displayIndex]?.durationSec ?? 0;
  const progress = duration > 0 ? (time / duration) * 100 : 0;
  const canStep = isActive && player.tracks.length > 1;
  const displayTrack = player.tracks[displayIndex];
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (!displayTrack || downloading) return;
    setDownloading(true);
    try {
      await downloadFile(displayTrack.audio.url, trackDownloadFilename(displayTrack));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-white/40">{formatTime(time)}</span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!isActive}
          className="seek-slider h-1.5 min-w-0 flex-1 accent-white disabled:opacity-40"
          style={{ ["--progress" as string]: `${progress}%` }}
          aria-label="Seek"
        />
        <span className="w-9 shrink-0 text-[11px] tabular-nums text-white/40">{formatTime(duration)}</span>
      </div>

      <div className="relative flex items-center">
        <div className="flex items-center gap-1.5">
          <VolumeIcon volume={volume} />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="volume-slider h-1 w-14 flex-none accent-white sm:w-20"
            aria-label="Volume"
          />
        </div>

        <div className="absolute left-1/2 flex -translate-x-1/2 items-center gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={!canStep}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label="Previous track"
          >
            <SkipBack className="h-4 w-4" fill="currentColor" />
          </button>
          <button
            type="button"
            onClick={() => playTrack(player, displayIndex)}
            disabled={player.tracks.length === 0}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-b from-white to-neutral-300 text-black shadow-[0_0_0_1px_rgba(255,255,255,0.2),0_8px_24px_-4px_rgba(255,255,255,0.35)] transition-transform hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-30"
            aria-label={playingNow ? "Pause" : "Play"}
          >
            {playingNow ? (
              <Pause className="h-5 w-5" fill="currentColor" />
            ) : (
              <Play className="ml-0.5 h-5 w-5" fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canStep}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label="Next track"
          >
            <SkipForward className="h-4 w-4" fill="currentColor" />
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {player.downloadEnabled && displayTrack && (
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 disabled:opacity-50"
              aria-label="Download track"
              title="Download"
            >
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            </button>
          )}
          <EqControls />
          {showPin && isActive && (
            <button
              type="button"
              onClick={() => setPinned(pinned ? false : "bottom")}
              aria-pressed={Boolean(pinned)}
              title={pinned ? "Unpin player" : "Pin player"}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                pinned
                  ? "border-white/40 bg-white/15 text-white"
                  : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
              }`}
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
