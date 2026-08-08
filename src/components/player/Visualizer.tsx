"use client";

import { useEffect, useRef } from "react";
import { engineRefs } from "@/lib/player/engine";
import { usePlayerStore } from "@/lib/player/store";

const BAR_COUNT = 40;

/**
 * Pure cosmetic reactive spectrum, drawn on a <canvas> and mutated straight
 * from a requestAnimationFrame loop (no React state / no re-renders). Purely
 * grayscale: bar height + opacity only, no color.
 *
 * `active` must be the caller's own isActive check (its player === the
 * engine's global activePlayer). The engine only ever holds one analyser,
 * so `isPlaying` alone reflects whatever player is actually loaded — every
 * other rendered PlayerView would otherwise animate right along with it.
 */
export default function Visualizer({ active, className = "" }: { active: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const animating = active && isPlaying;
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx2d = canvas?.getContext("2d");
    if (!canvas || !ctx2d) return;

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      // Skip while hidden (display:none reports a 0x0 rect) instead of
      // zeroing the canvas out — otherwise, whichever of the mobile/web
      // variants was hidden at mount time stays stuck at 0x0 forever, since
      // a container-query or toggle-driven layout swap (as opposed to an
      // actual window resize) never fires a "resize" event to fix it.
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
    };
    resize();
    // ResizeObserver catches every reason this element's box can change size
    // — window resizes, container-query breakpoint flips, a parent toggling
    // classes — window's "resize" event alone only covers the first.
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const data = new Uint8Array(128);

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      const analyser = engineRefs.analyser;
      const width = canvas.width;
      const height = canvas.height;
      ctx2d.clearRect(0, 0, width, height);

      if (analyser && animating) {
        analyser.getByteFrequencyData(data as unknown as Uint8Array<ArrayBuffer>);
      } else {
        data.fill(0);
      }

      const gap = width * 0.006;
      const barWidth = (width - gap * (BAR_COUNT - 1)) / BAR_COUNT;
      const usableBins = Math.floor(data.length * 0.75); // low/mid bins read as more musically active

      for (let i = 0; i < BAR_COUNT; i++) {
        const binIndex = Math.floor((i / BAR_COUNT) * usableBins);
        const raw = data[binIndex] / 255;
        const idleFloor = 0.03;
        const magnitude = analyser && animating ? Math.max(raw, idleFloor) : idleFloor;
        const barHeight = Math.max(height * 0.04, magnitude * height);
        const x = i * (barWidth + gap);
        const y = height - barHeight;
        const opacity = 0.25 + magnitude * 0.65;
        ctx2d.fillStyle = `rgba(255,255,255,${opacity})`;
        const radius = Math.min(barWidth / 2, 3 * dpr);
        ctx2d.beginPath();
        if (typeof ctx2d.roundRect === "function") {
          ctx2d.roundRect(x, y, barWidth, barHeight, radius);
        } else {
          ctx2d.rect(x, y, barWidth, barHeight);
        }
        ctx2d.fill();
      }
    };

    draw();
    return () => {
      observer.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [animating]);

  return <canvas ref={canvasRef} className={className} />;
}
