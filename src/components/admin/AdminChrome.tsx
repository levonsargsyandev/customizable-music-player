"use client";

import type { ReactNode } from "react";
import { usePlayerStore } from "@/lib/player/store";
import AdminNav from "./AdminNav";
import DockedPlayerBar from "@/components/player/DockedPlayerBar";

export default function AdminChrome({ children }: { children: ReactNode }) {
  const pinned = usePlayerStore((s) => s.pinned);

  return (
    <div className="min-h-screen bg-neutral-950">
      {pinned === "top" && <DockedPlayerBar stackBelowNav />}
      <AdminNav />
      <main className={`mx-auto max-w-5xl px-4 py-8 ${pinned === "bottom" ? "pb-24" : ""}`}>{children}</main>
      {pinned === "bottom" && <DockedPlayerBar />}
    </div>
  );
}
