"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import type { PlayerKind } from "@/lib/player/types";

export default function CreatePlayerForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<PlayerKind>("album");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, title: title || null, subtitle: subtitle || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to create player");
      const { player } = await res.json();
      router.push(`/players/${player.id}`);
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-medium text-black transition-transform hover:scale-105 active:scale-95"
      >
        <Plus className="h-4 w-4" /> New player
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 sm:w-96"
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-white">New player</p>
        <button type="button" onClick={() => setOpen(false)} className="text-white/40 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex gap-2">
        {(["album", "mix"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`flex-1 rounded-lg border px-3 py-2 text-sm capitalize transition-colors ${
              kind === k ? "border-white/40 bg-white/15 text-white" : "border-white/10 text-white/50 hover:text-white"
            }`}
          >
            {k === "album" ? "Album" : "Mix / Playlist"}
          </button>
        ))}
      </div>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={kind === "album" ? "Album title" : "Playlist title"}
        className="rounded-lg border border-white/10 bg-black px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
      />
      <input
        value={subtitle}
        onChange={(e) => setSubtitle(e.target.value)}
        placeholder={kind === "album" ? "Artist name" : "Description"}
        className="rounded-lg border border-white/10 bg-black px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
      />

      {error && <p className="text-xs text-white/70">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-black transition-opacity disabled:opacity-50"
      >
        {submitting ? "Creating…" : "Create player"}
      </button>
    </form>
  );
}
