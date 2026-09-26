"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayerStore } from "@/lib/player/store";
import { engineRefs } from "@/lib/player/engine";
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
 *  - Reports a `pin` the moment the user hits this embed's own pin button,
 *    with a full snapshot of what's currently playing - loader.js hands
 *    that off to a dedicated, separate iframe it creates specifically to
 *    survive client-side navigation (see loader.js for why it can't just
 *    reuse this one), which is what the dock actually displays/controls
 *    from then on. This embed's own UI doesn't change when pinned; it just
 *    goes back to normal (see the `forceUnpin`/`pause` handling below).
 *  - Periodically reports ongoing playback state (title, cover, time,
 *    volume, ...) any time something is loaded here - not gated on this
 *    specific instance being the pinned one, since the dedicated pinned
 *    iframe above has no pin button of its own to have ever locally set
 *    that flag. loader.js only actually displays the reports that come
 *    from whichever iframe it's currently treating as pinned; every other
 *    report is harmless, unread bookkeeping.
 *  - Listens for `command` messages (play, seek, volume, ...) the dock's
 *    buttons send back, and a one-time `resume` message the dedicated
 *    pinned iframe gets right after loading, telling it what to actually
 *    start playing (see loader.js's "size" handling for why that's the
 *    right moment to send it).
 *  - Reports isPlaying so the loader can pause every *other* embedded
 *    player on the page — each embed is its own isolated iframe with its
 *    own audio element, so "only one plays at a time" across several
 *    embeds needs the host's help; within a single iframe playTrack()
 *    already handles that for free.
 *  - Applies `pause` (another embed - or the dedicated pinned iframe -
 *    started playing) and `forceUnpin` (this embed asked to pin, and
 *    loader.js has taken over via a separate iframe instead) commands from
 *    the host.
 *  - Counts a play (POSTs to /api/players/[id]/tracks/[trackId]/play) every
 *    time the shared <audio> element actually starts playing while this is
 *    the loaded player - this is the one thing here that has nothing to do
 *    with the host page at all, it's just the one place in the app that
 *    only ever runs for real embedded listeners, never for admin/preview
 *    playback inside IndyPlayerV2 itself.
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

    if (signature === "unpin") {
      window.parent.postMessage({ source: MESSAGE_SOURCE, type: "unpin", playerId: player.id }, "*");
      return;
    }

    // Read fresh rather than trusting the hook values above: this fires on
    // the same render that flipped `pinned` on, and the snapshot needs to
    // be exactly what's playing right now, not stale-by-a-render.
    const s = usePlayerStore.getState();
    window.parent.postMessage(
      {
        source: MESSAGE_SOURCE,
        type: "pin",
        playerId: player.id,
        state: {
          trackIndex: s.activeTrackIndex,
          currentTime: s.currentTime,
          volume: s.volume,
          isPlaying: s.isPlaying,
        },
      },
      "*",
    );
  }, [pinned, activePlayer, player.id]);

  useEffect(() => {
    if (window.parent === window) return;
    if (wasPlayingRef.current === isPlaying) return;
    wasPlayingRef.current = isPlaying;
    if (isPlaying) {
      window.parent.postMessage({ source: MESSAGE_SOURCE, type: "playing", playerId: player.id }, "*");
    }
  }, [isPlaying, player.id]);

  // The one thing here NOT gated on window.parent !== window - a play here
  // is a real listen regardless of whether this page happens to be sitting
  // in someone else's iframe at this exact moment, and it's still the
  // right signal even for the dedicated, invisible iframe loader.js creates
  // to back a pinned session (see loader.js) - that's still someone
  // actually listening, just via the dock instead of this visible embed.
  //
  // Listens on the shared <audio> element itself rather than deriving this
  // from the store's `isPlaying`/`activeTrackIndex`: a "play" event fires
  // every time playback actually starts, whether that's an explicit click,
  // resuming the same track after a pause (store.toggle() calls audio.play()
  // directly, with no store state transition distinguishable from "was
  // already playing"), or auto-advancing into the next track when one ends
  // (store.next() keeps `isPlaying` true the whole time, so it never
  // transitions false->true either) - reproducing that from store state
  // would mean separately tracking every one of those paths, where the
  // audio element already gives the exact right moment for free.
  useEffect(() => {
    const audio = engineRefs.audio;
    if (!audio) return;

    const onPlay = () => {
      const s = usePlayerStore.getState();
      if (s.activePlayer?.id !== player.id) return;
      const track = s.activePlayer.tracks[s.activeTrackIndex];
      if (!track) return;
      fetch(`/api/players/${player.id}/tracks/${track.id}/play`, { method: "POST" }).catch(() => {});
    };

    audio.addEventListener("play", onPlay);
    return () => audio.removeEventListener("play", onPlay);
  }, [player.id]);

  // Keeps the host informed of ongoing playback state any time this
  // player is the one loaded here - not gated on this specific iframe
  // being the pinned one (see the doc comment above for why: the
  // dedicated pinned iframe loader.js creates has no pin button of its
  // own, so it never locally sets `pinned` true, yet it's exactly the
  // report the dock needs on an ongoing basis). loader.js is the one
  // deciding whether anyone's actually listening to a given report.
  useEffect(() => {
    if (window.parent === window) return;
    const interval = setInterval(() => {
      const s = usePlayerStore.getState();
      const activePlayerData = s.activePlayer;
      if (!activePlayerData || activePlayerData.id !== player.id) return;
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
      if (data.type === "resume") {
        // Sent once, right after loader.js creates this iframe specifically
        // to take over a pin - see loader.js's "size" handling for why this
        // is the first moment it can be sent. playTrack is the one action
        // allowed to make a player active from a cold start (see its own
        // comment in store.ts); seek/setVolume then line it up with exactly
        // where the embed that requested pinning left off, and a pause
        // right after handles the (rarer) case where that embed was paused
        // when it was pinned - playTrack always starts playing, there's no
        // "load without playing" action to use instead.
        if (typeof data.trackIndex === "number") {
          store.playTrack(player, data.trackIndex);
          if (typeof data.currentTime === "number") store.seek(data.currentTime);
          if (typeof data.volume === "number") store.setVolume(data.volume);
          if (!data.isPlaying) store.pause();
        }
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
