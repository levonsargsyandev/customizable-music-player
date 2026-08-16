import { redirect } from "next/navigation";
import { listPlayers, getSettings } from "@/lib/player/db";
import { getSessionUser } from "@/lib/firebase/session";
import PreviewClient from "@/components/admin/PreviewClient";

export const dynamic = "force-dynamic";

export default async function PreviewPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [players, settings] = await Promise.all([listPlayers(user.uid), getSettings(user.uid)]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Preview</h1>
        <p className="text-sm text-white/40">See exactly what an embedded player looks like, and test pinning.</p>
      </div>
      <PreviewClient players={players} logoUrl={settings.logo?.url} />
    </div>
  );
}
