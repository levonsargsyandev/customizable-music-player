"use client";

import { useState } from "react";
import { Check, Code2 } from "lucide-react";
import type { Player } from "@/lib/player/types";

export default function EmbedCodeButton({ player }: { player: Player }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const origin = window.location.origin;
    // A completely normal iframe - it behaves like any other embedded
    // iframe (a YouTube video, say) because it is one, with no script
    // required to make it show up or scroll correctly. loader.js is only
    // for pinning: it doesn't create or size this iframe, it just listens
    // for messages this same embed sends once it's loaded, so it's safe to
    // paste this same snippet on as many pages/posts as you like (the
    // script no-ops after the first run), and a page that will never use
    // pinning can drop the <script> line entirely.
    const snippet = `<iframe src="${origin}/embed/${player.id}" width="100%" height="520" style="max-width:768px;border:0;border-radius:16px" allow="autoplay" loading="lazy"></iframe>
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
