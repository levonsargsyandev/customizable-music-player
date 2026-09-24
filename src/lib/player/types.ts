export type PlayerKind = "album" | "mix";

export interface ImageRef {
  url: string;
}

export interface TrackAudio {
  originalFilename: string;
  mimeType: "audio/mpeg";
  url: string;
  sizeBytes: number;
  bitrateKbps?: number;
}

export interface Track {
  id: string;
  title: string | null;
  artist: string | null;
  order: number;
  durationSec: number | null;
  audio: TrackAudio;
  cover: ImageRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface Player {
  id: string;
  ownerId: string | null;
  kind: PlayerKind;
  title: string | null;
  subtitle: string | null;
  cover: ImageRef | null;
  tracks: Track[];
  order: number;
  // Per-player, off by default — shows a download button next to every
  // track (both in the admin preview and any embed) when true.
  downloadEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  logo: ImageRef | null;
}
