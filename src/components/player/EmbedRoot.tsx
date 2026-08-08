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
 *  - Reports pin/unpin transitions. A `position: fixed` element inside this
 *    iframe can only ever dock within the iframe's own box, never the host
 *    page's real viewport — the loader handles true docking by moving this
 *    same iframe node to the host's <body>, which is also what lets
 *    playback survive the host page's client-side navigation (the iframe
 *    is no longer inside whatever DOM subtree the host's router swaps out).
 *  - Applies `mode` messages the loader sends back after moving the
 *    iframe, swapping to the compact docked bar to match the iframe's new
 *    (much shorter) box.
 *
 * Everything here no-ops outside an iframe (window.parent === window), e.g.
 * when visiting /embed/[playerId] directly — mode just stays "inline".
 */
export default function EmbedRoot({ player, logoUrl }: { player: Player; logoUrl?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<HostMode>("inline");
  const wasPinnedRef = useRef(false);
  const pinned = usePlayerStore((s) => s.pinned);
  const activePlayer = usePlayerStore((s) => s.activePlayer);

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
    if (wasPinnedRef.current === isThisPlayerPinned) return;
    wasPinnedRef.current = isThisPlayerPinned;
    window.parent.postMessage(
      { source: MESSAGE_SOURCE, type: isThisPlayerPinned ? "pin" : "unpin", playerId: player.id },
      "*",
    );
  }, [pinned, activePlayer, player.id]);

  useEffect(() => {
    if (window.parent === window) return;
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== HOST_MESSAGE_SOURCE || data.playerId !== player.id) return;
      if (data.type === "mode" && (data.mode === "inline" || data.mode === "docked")) {
        setMode(data.mode);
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
          <DockedPlayerBar />
        </div>
      )}
    </div>
  );
}
