import { getPlayer, getSettings } from "@/lib/player/db";
import PlayerEngineProvider from "@/components/player/PlayerEngineProvider";
import EmbedRoot from "@/components/player/EmbedRoot";

export const dynamic = "force-dynamic";

export default async function EmbedPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  const [player, settings] = await Promise.all([getPlayer(playerId), getSettings()]);

  if (!player) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
        <p className="text-sm text-white/40">Player not found.</p>
      </div>
    );
  }

  return (
    <div className="flex w-full items-center justify-center bg-neutral-950 @container">
      <PlayerEngineProvider>
        <EmbedRoot player={player} logoUrl={settings.logo?.url} />
      </PlayerEngineProvider>
    </div>
  );
}
