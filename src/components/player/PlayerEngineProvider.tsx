"use client";

import type { ReactNode } from "react";
import AudioEngine from "./AudioEngine";

/**
 * Mounts the single shared audio engine for this browsing context. Place
 * once, high in a layout that every route sharing playback state stays
 * inside of — see (admin)/layout.tsx and embed/[playerId]/page.tsx.
 */
export default function PlayerEngineProvider({ children }: { children: ReactNode }) {
  return (
    <>
      <AudioEngine />
      {children}
    </>
  );
}
