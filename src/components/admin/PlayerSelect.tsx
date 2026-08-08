"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { Player } from "@/lib/player/types";
import { displayCover, displaySubtitle, displayTitle } from "@/lib/player/fallbacks";

export default function PlayerSelect({
  players,
  selectedId,
  onChange,
}: {
  players: Player[];
  selectedId: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = players.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative w-full max-w-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left transition-colors hover:bg-white/[0.07]"
      >
        <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg">
          {selected && <Image src={displayCover(selected)} alt="" fill sizes="36px" className="object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-white">{selected ? displayTitle(selected) : "Select a player"}</p>
          {selected && <p className="truncate text-xs text-white/40">{displaySubtitle(selected)}</p>}
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute z-30 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-white/10 bg-neutral-900 p-1.5 shadow-2xl"
        >
          {players.map((player) => {
            const active = player.id === selectedId;
            return (
              <li key={player.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(player.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors ${
                    active ? "bg-white/10" : "hover:bg-white/5"
                  }`}
                >
                  <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-md">
                    <Image src={displayCover(player)} alt="" fill sizes="32px" className="object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-white">{displayTitle(player)}</p>
                    <p className="truncate text-xs text-white/40">{displaySubtitle(player)}</p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-white/70" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
