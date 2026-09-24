import type { Player, Track } from "./types";

export const FALLBACK_ALBUM_COVER = "/placeholders/album-cover.svg";
export const FALLBACK_TRACK_COVER = "/placeholders/track-cover.svg";

export function displayTitle(player: Player): string {
  return player.title?.trim() || "Untitled Player";
}

export function displaySubtitle(player: Player): string {
  if (player.subtitle?.trim()) return player.subtitle.trim();
  return player.kind === "album" ? "Unknown Artist" : "Mixed playlist";
}

export function displayCover(player: Player): string {
  return player.cover?.url || FALLBACK_ALBUM_COVER;
}

export function trackTitle(track: Track): string {
  if (track.title?.trim()) return track.title.trim();
  const base = track.audio.originalFilename.replace(/\.[^.]+$/, "");
  return base || "Untitled Track";
}

export function trackArtist(track: Track, player: Player): string {
  if (track.artist?.trim()) return track.artist.trim();
  return player.kind === "album" ? displaySubtitle(player) : "Unknown Artist";
}

// Bunny's CDN (unlike most) honors a `?download=<name>` query param by
// adding a Content-Disposition: attachment response header — the plain
// HTML `download` attribute alone doesn't force a download for a
// cross-origin URL like this one, which the Bunny pull zone always is.
export function trackDownloadUrl(track: Track): string {
  const filename = `${trackTitle(track)}.mp3`.replace(/[\\/]/g, "-");
  return `${track.audio.url}?download=${encodeURIComponent(filename)}`;
}

export function trackCover(track: Track, player: Player): string {
  if (track.cover?.url) return track.cover.url;
  if (player.kind === "album") return displayCover(player);
  return player.cover?.url || FALLBACK_TRACK_COVER;
}
