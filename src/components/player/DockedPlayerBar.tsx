"use client";

import Image from "next/image";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlayerStore } from "@/lib/player/store";
import { displayTitle, trackArtist, trackCover, trackTitle } from "@/lib/player/fallbacks";
import { formatTime } from "@/lib/player/format";

function VolumeIcon({ volume }: { volume: number }) {
  if (volume === 0) return <VolumeX className="h-3.5 w-3.5" />;
  if (volume < 0.5) return <Volume1 className="h-3.5 w-3.5" />;
  return <Volume2 className="h-3.5 w-3.5" />;
}

/**
 * The floating bar that appears once a player is pinned. Lives in the shared
 * admin layout alongside AudioEngine, so it (and the audio it controls)
 * survives client-side navigation between admin routes.
 *
 * `stackBelowNav`: when true, a top-pin renders `sticky` instead of `fixed`
 * and must be placed immediately before the admin nav in the DOM — two
 * adjacent `sticky top-0` siblings stack naturally without overlapping.
 * Without this, a `fixed top-0` bar would sit on top of (and hide) the nav.
 */
export default function DockedPlayerBar({
  stackBelowNav = false,
  variant = "fixed",
}: {
  stackBelowNav?: boolean;
  /**
   * "fixed" (default): the standalone in-app dock — pins itself to the
   * viewport edge via `position: fixed`, used in the admin layout and when
   * an /embed page is visited directly (not through loader.js).
   *
   * "fill": rendered inside an iframe that loader.js has already moved to
   * the host page's <body> and positioned itself — this just fills that
   * box naturally instead of adding its own fixed positioning on top.
   */
  variant?: "fixed" | "fill";
}) {
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const activeTrackIndex = usePlayerStore((s) => s.activeTrackIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const volume = usePlayerStore((s) => s.volume);
  const pinned = usePlayerStore((s) => s.pinned);
  const toggle = usePlayerStore((s) => s.toggle);
  const next = usePlayerStore((s) => s.next);
  const prev = usePlayerStore((s) => s.prev);
  const seek = usePlayerStore((s) => s.seek);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const setPinned = usePlayerStore((s) => s.setPinned);

  if (!activePlayer) return null;
  if (variant === "fixed" && !pinned) return null;

  const track = activePlayer.tracks[activeTrackIndex];
  const cover = track ? trackCover(track, activePlayer) : "/placeholders/album-cover.svg";
  const title = track ? trackTitle(track) : displayTitle(activePlayer);
  const subtitle = track ? trackArtist(track, activePlayer) : "";
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const canStep = activePlayer.tracks.length > 1;

  const outerClassName =
    variant === "fill"
      ? "w-full border-white/10 bg-gradient-to-b from-neutral-900/95 to-black/95 backdrop-blur-xl"
      : `inset-x-0 z-50 border-white/10 bg-gradient-to-b from-neutral-900/95 to-black/95 backdrop-blur-xl ${
          pinned === "top"
            ? `${stackBelowNav ? "sticky" : "fixed"} top-0 border-b`
            : "fixed bottom-0 border-t"
        }`;

  return (
    <div className={outerClassName}>
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg">
          <Image src={cover} alt="" fill sizes="40px" className="object-cover" />
        </div>
        <div className="min-w-0 w-24 shrink-0 sm:w-36">
          <p className="truncate text-sm text-white">{title}</p>
          <p className="truncate text-xs text-white/40">{subtitle}</p>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={prev}
            disabled={!canStep}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label="Previous track"
          >
            <SkipBack className="h-3.5 w-3.5" fill="currentColor" />
          </button>
          <button
            type="button"
            onClick={toggle}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 active:scale-95"
            aria-label={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" fill="currentColor" />
            ) : (
              <Play className="ml-0.5 h-4 w-4" fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canStep}
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30"
            aria-label="Next track"
          >
            <SkipForward className="h-3.5 w-3.5" fill="currentColor" />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="hidden w-9 shrink-0 text-right text-[11px] tabular-nums text-white/40 sm:inline">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            className="seek-slider h-1 min-w-0 flex-1 accent-white"
            style={{ ["--progress" as string]: `${progress}%` }}
            aria-label="Seek"
          />
          <span className="hidden w-9 shrink-0 text-[11px] tabular-nums text-white/40 sm:inline">
            {formatTime(duration)}
          </span>
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <VolumeIcon volume={volume} />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="volume-slider h-1 w-16 flex-none accent-white"
            aria-label="Volume"
          />
        </div>

        <div className="flex items-center gap-1 border-l border-white/10 pl-2">
          {variant === "fixed" && (
            <button
              type="button"
              onClick={() => setPinned(pinned === "top" ? "bottom" : "top")}
              title={pinned === "top" ? "Dock to bottom" : "Dock to top"}
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
            >
              {pinned === "top" ? <ArrowDownToLine className="h-3.5 w-3.5" /> : <ArrowUpToLine className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPinned(false)}
            title="Unpin"
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
