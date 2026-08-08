"use client";

import { useState } from "react";
import { usePlayerStore, type EqState } from "@/lib/player/store";

const BANDS: Array<{ key: keyof EqState; label: string }> = [
  { key: "bass", label: "Bass" },
  { key: "mid", label: "Mid" },
  { key: "treble", label: "Treble" },
];

export default function EqControls() {
  const [open, setOpen] = useState(false);
  const eq = usePlayerStore((s) => s.eq);
  const setEqBand = usePlayerStore((s) => s.setEqBand);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-pressed={open}
        title="Equalizer"
        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
          open ? "border-white/40 bg-white/15 text-white" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
          <circle cx="9" cy="6" r="1.8" fill="currentColor" stroke="none" />
          <circle cx="16" cy="12" r="1.8" fill="currentColor" stroke="none" />
          <circle cx="10" cy="18" r="1.8" fill="currentColor" stroke="none" />
        </svg>
      </button>

      {open && (
        <div className="absolute bottom-full right-0 z-20 mb-3 flex gap-4 rounded-2xl border border-white/10 bg-black/90 p-4 shadow-2xl backdrop-blur-xl">
          {BANDS.map(({ key, label }) => (
            <div key={key} className="flex flex-col items-center gap-2">
              <span className="text-[10px] tabular-nums text-white/50">{eq[key] > 0 ? `+${eq[key]}` : eq[key]}</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={eq[key]}
                onChange={(e) => setEqBand(key, Number(e.target.value))}
                className="eq-slider h-24 w-1.5 accent-white"
                style={{ writingMode: "vertical-lr", direction: "rtl" }}
              />
              <span className="text-[10px] uppercase tracking-wide text-white/50">{label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
