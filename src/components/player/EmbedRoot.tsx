"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayerStore } from "@/lib/player/store";
import { displayCover, displayTitle, trackArtist, trackCover, trackTitle } from "@/lib/player/fallbacks";
import type { Player } from "@/lib/player/types";
import PlayerView from "./PlayerView";
import DockedPlayerBar from "./DockedPlayerBar";

const MESSAGE_SOURCE = "indyplayer";
const HOST_MESSAGE_SOURCE = "indyplayer-host";
const STATE_REPORT_INTERVAL_MS = 400;

function toAbsoluteUrl(url: string) {
  return url.startsWith("http") ? url : `${window.location.origin}${url}`;
}

/**
 * Client-side root of /embed/[playerId] — a Server Component page can't
 * pass a render-prop function to a Client Component (functions aren't
 * serializable across that boundary), so this stays a plain component
 * rather than something composed from the page.
 *
 * Bridges this iframe to a host page running loader.js (see
 * /public/loader.js):
 *  - Reports this element's rendered height on every change, so the iframe
 *    box can track PlayerView's actual layout — which changes shape by
 *    container width, not something a fixed height attribute can predict.
 *  - Reports pin/unpin transitions. The loader's own persistent dock bar
 *    (not another iframe — see loader.js) is what actually shows/controls
 *    a pinned player; this embed's own UI never changes when pinned, it
 *    always just renders normally, on its own page, for as long as its
 *    placeholder exists.
 *  - While pinned, periodically reports playback state (title, cover,
 *    time, volume, ...) so the loader's dock has something to display, and
 *    listens for `command` messages the dock's buttons send back (play,
 *    seek, volume, ...) so it actually controls this same audio session.
 *  - Reports isPlaying so the loader can pause every *other* embedded
 *    player on the page — each embed is its own isolated iframe with its
 *    own audio element, so "only one plays at a time" across several
 *    embeds needs the host's help; within a single iframe playTrack()
 *    already handles that for free.
 *  - Applies `pause` (another embed started playing) and `forceUnpin`
 *    (a different player was pinned instead of this one) commands from
 *    the host.
 *
 * Everything here no-ops outside an iframe (window.parent === window), e.g.
 * when visiting /embed/[playerId] directly — the fallback fixed dock bar
 * below (unaffected by any of this) covers that case instead.
 */
export default function EmbedRoot({ player, logoUrl }: { player: Player; logoUrl?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [isEmbedded, setIsEmbedded] = useState(false);
  const lastPinSignatureRef = useRef<string | null>(null);
  const wasPlayingRef = useRef(false);
  const pinned = usePlayerStore((s) => s.pinned);
  const activePlayer = usePlayerStore((s) => s.activePlayer);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  useEffect(() => {
    setIsEmbedded(window.parent !== window);
  }, []);

  useEffect(() => {
    if (window.parent === window) return;
    const el = ref.current;
    if (!el) return;

    const reportSize = () => {
      window.parent.postMessage(
        { source: MESSAGE_SOURCE, type: "size", playerId: player.id, height: Math.ceil(el.getBoundingClientRect().height) },
        "*",
      );
    };

    const observer = new ResizeObserver(reportSize);
    observer.observe(el);
    reportSize();

    return () => observer.disconnect();
  }, [player.id]);

  useEffect(() => {
    if (window.parent === window) return;
    const isThisPlayerPinned = Boolean(pinned) && activePlayer?.id === player.id;
    const signature = isThisPlayerPinned ? "pin" : "unpin";
    if (lastPinSignatureRef.current === signature) return;
    lastPinSignatureRef.current = signature;
    window.parent.postMessage({ source: MESSAGE_SOURCE, type: signature, playerId: player.id }, "*");
  }, [pinned, activePlayer, player.id]);

  useEffect(() => {
    if (window.parent === window) return;
    if (wasPlayingRef.current === isPlaying) return;
    wasPlayingRef.current = isPlaying;
    if (isPlaying) {
      window.parent.postMessage({ source: MESSAGE_SOURCE, type: "playing", playerId: player.id }, "*");
    }
  }, [isPlaying, player.id]);

  // While pinned, keep the host's dock fed with what to display — it holds
  // no playback state of its own, it just mirrors whatever this reports.
  useEffect(() => {
    if (window.parent === window) return;
    const interval = setInterval(() => {
      const s = usePlayerStore.getState();
      const isThisPlayerPinned = Boolean(s.pinned) && s.activePlayer?.id === player.id;
      if (!isThisPlayerPinned) return;
      const activePlayerData = s.activePlayer;
      const track = activePlayerData?.tracks[s.activeTrackIndex];
      const title = track ? trackTitle(track) : displayTitle(player);
      const subtitle = track && activePlayerData ? trackArtist(track, activePlayerData) : "";
      const cover = track && activePlayerData ? trackCover(track, activePlayerData) : displayCover(player);
      window.parent.postMessage(
        {
          source: MESSAGE_SOURCE,
          type: "state",
          playerId: player.id,
          state: {
            title,
            subtitle,
            cover: toAbsoluteUrl(cover),
            currentTime: s.currentTime,
            duration: s.duration,
            isPlaying: s.isPlaying,
            volume: s.volume,
            canStep: (activePlayerData?.tracks.length ?? 0) > 1,
          },
        },
        "*",
      );
    }, STATE_REPORT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [player]);

  useEffect(() => {
    if (window.parent === window) return;
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== HOST_MESSAGE_SOURCE || data.playerId !== player.id) return;
      const store = usePlayerStore.getState();

      if (data.type === "pause") {
        store.pause();
      }
      if (data.type === "forceUnpin") {
        store.setPinned(false);
      }
      if (data.type === "command") {
        if (data.command === "toggle") store.toggle();
        if (data.command === "next") store.next();
        if (data.command === "prev") store.prev();
        if (data.command === "seek" && typeof data.value === "number") store.seek(data.value);
        if (data.command === "setVolume" && typeof data.value === "number") store.setVolume(data.value);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [player.id]);

  return (
    <div ref={ref} className="flex w-full min-w-0 items-center justify-center p-3">
      <PlayerView player={player} logoUrl={logoUrl} />
      {/* Only as a fallback for a bare, loader-less iframe embed (or a
          direct standalone visit) — a host running loader.js shows its own
          persistent dock instead (see loader.js), and this `fixed` bar
          would otherwise show up confined to this iframe's own box. */}
      {!isEmbedded && <DockedPlayerBar />}
    </div>
  );
}
