import type { ReactNode } from "react";
import AdminChrome from "@/components/admin/AdminChrome";
import PlayerEngineProvider from "@/components/player/PlayerEngineProvider";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <PlayerEngineProvider>
      <AdminChrome>{children}</AdminChrome>
    </PlayerEngineProvider>
  );
}
