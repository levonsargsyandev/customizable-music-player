import { getOwnerLogo, getPlayerPublic } from "@/lib/player/db";
import PlayerEngineProvider from "@/components/player/PlayerEngineProvider";
import EmbedRoot from "@/components/player/EmbedRoot";

export const dynamic = "force-dynamic";

// Deliberately unauthenticated — this is what third-party sites embed via
// loader.js, so it must keep working with no session at all. It reads the
// player straight from Firestore with no ownership check
// (getPlayerPublic), and shows that specific player's *owner's* logo
// (getOwnerLogo) rather than any notion of "the current user's" logo, since
// there is no current user here.
export default async function EmbedPage({ params }: { params: Promise<{ playerId: string }> }) {
  const { playerId } = await params;
  const player = await getPlayerPublic(playerId);

  if (!player) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
        <p className="text-sm text-white/40">Player not found.</p>
      </div>
    );
  }

  const logo = player.ownerId ? await getOwnerLogo(player.ownerId) : null;

  return (
    <div className="flex w-full items-center justify-center bg-neutral-950 @container">
      <PlayerEngineProvider>
        <EmbedRoot player={player} logoUrl={logo?.url} />
      </PlayerEngineProvider>
    </div>
  );
}
