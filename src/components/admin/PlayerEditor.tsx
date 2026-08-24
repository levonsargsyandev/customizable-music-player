"use client";

import { useState } from "react";
import type { Player } from "@/lib/player/types";
import PlayerMetaForm from "./PlayerMetaForm";
import TrackManager from "./TrackManager";

// Holds the "a recording is being made/saved" flag shared between the two
// siblings below — PlayerMetaForm needs to lock its own controls
// (title/subtitle/cover/delete) for the same span TrackManager locks its
// own, since deleting the player mid-save would race the in-flight upload
// and leave an orphaned file in Bunny with nowhere to attach the track.
export default function PlayerEditor({ player }: { player: Player }) {
  const [recordingActive, setRecordingActive] = useState(false);

  return (
    <>
      <PlayerMetaForm player={player} locked={recordingActive} />
      <TrackManager player={player} onRecordingActiveChange={setRecordingActive} />
    </>
  );
}
