"use client";

import { useState } from "react";
import { Check, Code2 } from "lucide-react";
import type { Player } from "@/lib/player/types";

export default function EmbedCodeButton({ player }: { player: Player }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const origin = window.location.origin;
    // loader.js does the actual work (creating the iframe, sizing it,
    // moving it to a fixed dock on pin) — see /public/loader.js. It's safe
    // to paste this same snippet on as many pages/posts as you like: the
    // loader no-ops after the first run, but pinning still survives
    // navigating to a page that never included it, since the loader's
    // state lives on `window` for the browser tab's lifetime, not tied to
    // wherever this <script> tag happened to be written.
    const snippet = `<div data-indyplayer-id="${player.id}"></div>
<script src="${origin}/loader.js"></script>`;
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
