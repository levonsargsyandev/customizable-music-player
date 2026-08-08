"use client";

import Image from "next/image";
import { useEffect } from "react";
import { usePlayerStore } from "@/lib/player/store";
import { displayCover, displaySubtitle, displayTitle, trackArtist, trackCover, trackTitle } from "@/lib/player/fallbacks";
import type { Player } from "@/lib/player/types";
import TransportControls from "./TransportControls";
import TrackList from "./TrackList";
import Visualizer from "./Visualizer";

/**
 * The single shared, read-only player UI. Used by both the public /embed
 * route and the admin preview page — it has no editing affordances at all,
 * so "read-only" isn't a prop, it's just what this component is.
 *
 * Merely rendering this component must NOT touch the shared audio engine —
 * otherwise viewing player B's page would silently stop player A if A is
 * currently pinned/playing. It only ever takes over playback in response to
 * an explicit click (see TransportControls / TrackList calling playTrack).
 *
 * Layout responds to its wrapper's actual width via container queries (not
 * the browser viewport) — compact/vertical below the `@lg` threshold (an
 * iframe embedded narrow, a phone), a 16:9 widescreen "hero" frame with
 * overlaid controls above it (like a video player) once there's room. The
 * caller must wrap this in a `@container` element that has a definite width
 * (e.g. `w-full` or a fixed width) — container queries need that, and an
 * ancestor with only a `max-w-*` cap and no `width` collapses instead.
 */
export default function PlayerView({
  player,
  showPin = true,
  logoUrl,
}: {
  player: Player;
  showPin?: boolean;
  logoUrl?: string | null;
}) {
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const activeTrackIndex = usePlayerStore((s) => s.activeTrackIndex);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const syncPlayerData = usePlayerStore((s) => s.syncPlayerData);

  const isActive = activePlayer?.id === player.id;

  useEffect(() => {
    // Only refresh data for a player that's already loaded (e.g. a track
    // was added/renamed while it's playing). Never load a player just
    // because its page was rendered — that must stay an explicit action.
    if (usePlayerStore.getState().activePlayer?.id === player.id) {
      syncPlayerData(player);
    }
  }, [player, syncPlayerData]);

  const currentTrack = isActive ? player.tracks[activeTrackIndex] : player.tracks[0];
  const cover = currentTrack ? trackCover(currentTrack, player) : displayCover(player);
  const title = currentTrack ? trackTitle(currentTrack) : displayTitle(player);
  const subtitle = currentTrack ? trackArtist(currentTrack, player) : displaySubtitle(player);
  const playingNow = isActive && isPlaying;

  const kindLabel = player.kind === "album" ? "Album" : "Playlist";

  return (
    <div className="flex w-full max-w-sm flex-col gap-5 rounded-3xl border border-white/10 bg-gradient-to-b from-neutral-800 via-neutral-900 to-black p-5 text-white shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] @lg:max-w-none @lg:gap-4">
      <div className="flex items-center justify-between gap-3 @lg:hidden">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium uppercase tracking-[0.2em] text-white/40">{kindLabel}</p>
          <h2 className="truncate text-base font-semibold text-white">{displayTitle(player)}</h2>
        </div>
        {logoUrl && (
          // Plain <img>, not next/image: we don't know the logo's real
          // dimensions, and next/image needs a width/height hint upfront —
          // a wrong guess leaves blank padding around it. A plain <img>
          // just sizes from the real file, capped by width, height auto.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="max-w-[100px] w-auto h-auto shrink-0 object-contain" />
        )}
      </div>

      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-neutral-900 @lg:aspect-video">
        {/* Blurred fill: on `@lg` the sharp image switches to object-contain
            (so it's never cropped), which can leave letterboxed gaps — this
            layer fills those with a soft blur instead of flat black. */}
        <div
          aria-hidden
          className={`absolute inset-0 scale-110 bg-cover bg-center blur-2xl transition-opacity duration-700 ${
            playingNow ? "opacity-70" : "opacity-40"
          }`}
          style={{ backgroundImage: `url(${cover})` }}
        />
        <Image
          src={cover}
          alt=""
          fill
          sizes="(min-width: 512px) 768px, 384px"
          className="relative object-cover @lg:object-contain"
          priority
        />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/95 via-black/60 to-transparent @lg:h-36" />
        <div
          className={`pointer-events-none absolute inset-0 rounded-2xl ring-1 transition-all duration-700 ${
            playingNow ? "ring-white/25" : "ring-white/0"
          }`}
        />

        {/* Mobile: just the visualizer sits over the cover; title + controls live below. */}
        <div className="absolute inset-x-3 bottom-2 h-10 @lg:hidden">
          <Visualizer active={isActive} className="h-full w-full" />
        </div>

        {/* Web (`@lg`+): logo docked top-right, over a small scrim for legibility. */}
        {logoUrl && (
          <div className="absolute right-4 top-4 hidden rounded-xl bg-black/30 p-2 backdrop-blur-sm @lg:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" className="max-w-[100px] w-auto h-auto object-contain" />
          </div>
        )}

        {/* Web (`@lg`+): title + controls overlay the bottom of the 16:9 frame, like a video player's control bar. */}
        <div className="absolute inset-x-0 bottom-0 hidden flex-col gap-3 p-5 @lg:flex">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium uppercase tracking-[0.2em] text-white/50">{kindLabel}</p>
              <p className="truncate text-xl font-semibold text-white">{title}</p>
              <p className="truncate text-sm text-white/60">{subtitle}</p>
            </div>
            <div className="h-8 w-28 shrink-0">
              <Visualizer active={isActive} className="h-full w-full" />
            </div>
          </div>
          <TransportControls player={player} showPin={showPin} />
        </div>
      </div>

      {/* Mobile: title + controls below the cover. */}
      <div className="min-w-0 text-center @lg:hidden">
        <p className="truncate text-lg font-semibold text-white">{title}</p>
        <p className="truncate text-sm text-white/50">{subtitle}</p>
      </div>
      <div className="@lg:hidden">
        <TransportControls player={player} showPin={showPin} />
      </div>

      {player.tracks.length > 1 && (
        <div className="max-h-64 overflow-y-auto border-t border-white/10 pt-3 @lg:max-h-56">
          <TrackList player={player} />
        </div>
      )}
    </div>
  );
}
