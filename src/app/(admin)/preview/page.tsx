import { listPlayers, getSettings } from "@/lib/player/db";
import PreviewClient from "@/components/admin/PreviewClient";

export const dynamic = "force-dynamic";

export default async function PreviewPage() {
  const [players, settings] = await Promise.all([listPlayers(), getSettings()]);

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
