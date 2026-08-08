"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, X } from "lucide-react";
import type { Settings } from "@/lib/player/types";

export default function LogoUploader({ settings }: { settings: Settings }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleUpload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("image", file);
      await fetch("/api/settings/logo", { method: "POST", body: form });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    try {
      await fetch("/api/settings/logo", { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Company logo</h2>
        <p className="text-sm text-white/40">
          Shown next to the title on every one of your players — in the admin preview and in the embedded player.
        </p>
      </div>

      <div className={`flex items-center gap-4 ${busy ? "opacity-60" : ""}`}>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="group relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black"
          title="Change logo"
        >
          {settings.logo ? (
            <Image src={settings.logo.url} alt="" fill sizes="64px" className="object-contain p-2" />
          ) : (
            <ImagePlus className="h-5 w-5 text-white/30" />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <ImagePlus className="h-5 w-5 text-white" />
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
        />

        {settings.logo && (
          <button
            type="button"
            onClick={handleRemove}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" /> Remove logo
          </button>
        )}
      </div>
    </div>
  );
}
