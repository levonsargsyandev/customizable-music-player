import { notFound, redirect } from "next/navigation";
import { getPlayer, getSettings } from "@/lib/player/db";
import { getSessionUser } from "@/lib/firebase/session";
import PlayerMetaForm from "@/components/admin/PlayerMetaForm";
import TrackManager from "@/components/admin/TrackManager";
import PlayerView from "@/components/player/PlayerView";

export const dynamic = "force-dynamic";

export default async function PlayerEditPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const [player, settings] = await Promise.all([getPlayer(id, user.uid), getSettings(user.uid)]);
  if (!player) notFound();

  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <PlayerMetaForm player={player} />
        <TrackManager player={player} />
      </div>
      <div className="flex w-full justify-center @container lg:sticky lg:top-20 lg:w-96 lg:shrink-0">
        <PlayerView player={player} logoUrl={settings.logo?.url} />
      </div>
    </div>
  );
}
