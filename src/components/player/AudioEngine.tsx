"use client";

import { useEffect, useRef } from "react";
import { usePlayerStore } from "@/lib/player/store";
import { ensureAudioGraph } from "@/lib/player/engine";

/**
 * Mounted exactly once per browsing context (admin shell, or a standalone
 * embed/preview page). Owns the real <audio> element so it survives client
 * navigation as long as it stays inside a shared layout — this is what makes
 * pinned playback continue across route changes.
 */
export default function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const handleTimeUpdate = usePlayerStore((s) => s.handleTimeUpdate);
  const handleEnded = usePlayerStore((s) => s.handleEnded);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    ensureAudioGraph(audio);

    const onTimeUpdate = () => handleTimeUpdate(audio.currentTime, audio.duration || 0);
    const onLoadedMetadata = () => handleTimeUpdate(audio.currentTime, audio.duration || 0);
    const onEnded = () => handleEnded();

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("ended", onEnded);
    };
  }, [handleTimeUpdate, handleEnded]);

  // crossOrigin is required once audio is served from Bunny's CDN (a
  // different origin): ensureAudioGraph() routes playback through a
  // MediaElementAudioSourceNode for the EQ, and a cross-origin <audio>
  // element with no crossOrigin attribute is CORS-tainted — the Web Audio
  // graph then silently outputs silence instead of erroring. Requires the
  // Bunny Pull Zone to send CORS headers, or the browser refuses to load the
  // resource at all.
  return <audio ref={audioRef} preload="metadata" crossOrigin="anonymous" className="hidden" />;
}
