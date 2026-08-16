import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import AdminChrome from "@/components/admin/AdminChrome";
import PlayerEngineProvider from "@/components/player/PlayerEngineProvider";
import { getSessionUser } from "@/lib/firebase/session";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <PlayerEngineProvider>
      <AdminChrome>{children}</AdminChrome>
    </PlayerEngineProvider>
  );
}
