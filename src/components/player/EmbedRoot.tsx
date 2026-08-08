"use client";

import { useEffect, useRef, useState } from "react";
import { usePlayerStore } from "@/lib/player/store";
import type { Player } from "@/lib/player/types";
import PlayerView from "./PlayerView";
import DockedPlayerBar from "./DockedPlayerBar";

type HostMode = "inline" | "docked";

const MESSAGE_SOURCE = "indyplayer";
const HOST_MESSAGE_SOURCE = "indyplayer-host";

/**
 * Client-side root of /embed/[playerId] — a Server Component page can't
 * pass a render-prop function to a Client Component (functions aren't
 * serializable across that boundary), so the mode-switching logic that used
 * to live in a separate bridge component is folded in here instead.
 *
 * Bridges this iframe to a host page running loader.js (see
 * /public/loader.js):
 *  - Reports this element's rendered height on every change, so the iframe
 *    box can track PlayerView's actual layout — which changes shape by
 *    container width, not something a fixed height attribute can predict.
 *  - Reports pin/unpin transitions (and which side, top or bottom, the
 *    dock button is set to). The loader only actually relocates this iframe
 *    once its placeholder disappears from the host page (e.g. navigating
 *    away) — pinning by itself changes nothing visually here, so every
 *    embedded player stays fully visible regardless of pin state, matching
 *    how the admin app's own preview behaves.
 *  - Reports isPlaying so the loader can pause every *other* embedded
 *    player on the page — each embed is its own isolated iframe with its
 *    own audio element, so "only one plays at a time" across several
 *    embeds needs the host's help; within a single iframe playTrack()
 *    already handles that for free.
 *  - Applies `mode` messages the loader sends back once it actually
 *    relocates this iframe, swapping to the compact docked bar to match
 *    its new (much shorter) box, and `pause` commands triggered by another
 *    embedded player starting playback.
 *
 * Everything here no-ops outside an iframe (window.parent === window), e.g.
 * when visiting /embed/[playerId] directly — mode just stays "inline".
 */
export default function EmbedRoot({ player, logoUrl }: { player: Player; logoUrl?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<HostMode>("inline");
  // Whether this page is running inside an iframe at all — false during SSR
  // and the first client render (window.parent isn't known yet), corrected
  // right after mount. Only matters for whether the *fallback* fixed dock
  // bar below should render, and pinned is never true on that first paint,
  // so the brief window before this resolves is never actually visible.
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
    const position = pinned === "top" ? "top" : "bottom";
    const signature = isThisPlayerPinned ? `pin:${position}` : "unpin";
    if (lastPinSignatureRef.current === signature) return;
    lastPinSignatureRef.current = signature;
    window.parent.postMessage(
      { source: MESSAGE_SOURCE, type: isThisPlayerPinned ? "pin" : "unpin", playerId: player.id, position },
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

  useEffect(() => {
    if (window.parent === window) return;
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== HOST_MESSAGE_SOURCE || data.playerId !== player.id) return;
      if (data.type === "mode" && (data.mode === "inline" || data.mode === "docked")) {
        setMode(data.mode);
      }
      if (data.type === "pause") {
        usePlayerStore.getState().pause();
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [player.id]);

  return (
    <div ref={ref} className="w-full min-w-0">
      {mode === "docked" ? (
        <DockedPlayerBar variant="fill" />
      ) : (
        <div className="flex w-full items-center justify-center p-3">
          <PlayerView player={player} logoUrl={logoUrl} />
          {/* Only as a fallback for a bare, loader-less iframe embed (or a
              direct standalone visit) — a host running loader.js handles
              actual docking itself via `mode`, and this `fixed` bar would
              otherwise show up confined to this iframe's own box, stacked
              redundantly under the still-visible PlayerView above. */}
          {!isEmbedded && <DockedPlayerBar />}
        </div>
      )}
    </div>
  );
}
