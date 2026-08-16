import { redirect } from "next/navigation";
import { listPlayers } from "@/lib/player/db";
import { getSessionUser } from "@/lib/firebase/session";
import CreatePlayerForm from "@/components/admin/CreatePlayerForm";
import PlayersGrid from "@/components/admin/PlayersGrid";

export const dynamic = "force-dynamic";

export default async function PlayersPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const players = await listPlayers(user.uid);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Players</h1>
          <p className="text-sm text-white/40">Create albums or mixes, upload tracks, and embed them anywhere.</p>
        </div>
        <CreatePlayerForm />
      </div>
      <PlayersGrid players={players} />
    </div>
  );
}
