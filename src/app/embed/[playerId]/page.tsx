import { getPlayer, getSettings } from "@/lib/player/db";
import PlayerEngineProvider from "@/components/player/PlayerEngineProvider";
import PlayerView from "@/components/player/PlayerView";
import DockedPlayerBar from "@/components/player/DockedPlayerBar";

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
    <div className="flex min-h-screen w-full items-center justify-center bg-neutral-950 p-3 @container">
      <PlayerEngineProvider>
        <PlayerView player={player} logoUrl={settings.logo?.url} />
        <DockedPlayerBar />
      </PlayerEngineProvider>
    </div>
  );
}
