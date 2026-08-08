"use client";

import { useState } from "react";
import { Check, Code2 } from "lucide-react";
import type { Player } from "@/lib/player/types";

export default function EmbedCodeButton({ player }: { player: Player }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const origin = window.location.origin;
    const src = `${origin}/embed/${player.id}`;
    const height = player.kind === "mix" ? 640 : 520;
    const snippet = `<iframe src="${src}" width="420" height="${height}" style="border:0;border-radius:16px;overflow:hidden;background:#000" allow="autoplay" loading="lazy"></iframe>`;
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/70 transition-colors hover:bg-white/10 hover:text-white"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
      {copied ? "Copied!" : "Embed code"}
    </button>
  );
}
