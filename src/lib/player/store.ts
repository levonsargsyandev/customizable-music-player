import { create } from "zustand";
import { engineRefs, ensureAudioGraph } from "./engine";
import type { Player } from "./types";

export interface EqState {
  bass: number; // dB, -12..12
  mid: number;
  treble: number;
}

export type PinPosition = false | "top" | "bottom";

interface PlayerStoreState {
  activePlayer: Player | null;
  activeTrackIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  eq: EqState;
  pinned: PinPosition;

  loadPlayer: (player: Player, autoplay?: boolean) => void;
  syncPlayerData: (player: Player) => void;
  selectTrack: (index: number, autoplay?: boolean) => void;
  playTrack: (player: Player, index: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;
  setEqBand: (band: keyof EqState, value: number) => void;
  setPinned: (pos: PinPosition) => void;
  handleTimeUpdate: (currentTime: number, duration: number) => void;
  handleEnded: () => void;
}

function applyTrack(player: Player, index: number, autoplay: boolean) {
  const track = player.tracks[index];
  const audio = engineRefs.audio;
  if (!audio || !track) return;
  audio.src = track.audio.url;
  if (autoplay) {
    ensureAudioGraph(audio);
    engineRefs.ctx?.resume();
    audio.play().catch(() => {});
  }
}

export const usePlayerStore = create<PlayerStoreState>((set, get) => ({
  activePlayer: null,
  activeTrackIndex: 0,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  eq: { bass: 0, mid: 0, treble: 0 },
  pinned: false,

  loadPlayer: (player, autoplay = false) => {
    const hasTracks = player.tracks.length > 0;
    set({ activePlayer: player, activeTrackIndex: 0, currentTime: 0, isPlaying: autoplay && hasTracks });
    applyTrack(player, 0, autoplay);
  },

  syncPlayerData: (player) => {
    set({ activePlayer: player });
  },

  selectTrack: (index, autoplay = true) => {
    const { activePlayer } = get();
    if (!activePlayer || index < 0 || index >= activePlayer.tracks.length) return;
    set({ activeTrackIndex: index, currentTime: 0, isPlaying: autoplay });
    applyTrack(activePlayer, index, autoplay);
  },

  // The one entry point for "the user explicitly asked to play something"
  // (a track row, or a card's main play button). This is the only action
  // allowed to make `player` the global active player — merely rendering a
  // player's page must never do that, or viewing a different player would
  // silently hijack/stop whatever is currently pinned and playing.
  playTrack: (player, index) => {
    const { activePlayer, activeTrackIndex } = get();
    const isSamePlayer = activePlayer?.id === player.id;

    if (isSamePlayer && index === activeTrackIndex) {
      get().toggle();
      return;
    }
    if (isSamePlayer) {
      get().selectTrack(index, true);
      return;
    }
    const hasTrack = index >= 0 && index < player.tracks.length;
    set({ activePlayer: player, activeTrackIndex: index, currentTime: 0, isPlaying: hasTrack });
    applyTrack(player, index, true);
  },

  play: () => {
    const audio = engineRefs.audio;
    const { activePlayer } = get();
    if (!audio || !activePlayer?.tracks.length) return;
    ensureAudioGraph(audio);
    engineRefs.ctx?.resume();
    audio.play().catch(() => {});
    set({ isPlaying: true });
  },

  pause: () => {
    engineRefs.audio?.pause();
    set({ isPlaying: false });
  },

  toggle: () => {
    if (get().isPlaying) get().pause();
    else get().play();
  },

  next: () => {
    const { activePlayer, activeTrackIndex } = get();
    if (!activePlayer) return;
    const nextIndex = activeTrackIndex + 1;
    if (nextIndex < activePlayer.tracks.length) get().selectTrack(nextIndex, true);
  },

  prev: () => {
    const { activePlayer, activeTrackIndex, currentTime } = get();
    if (!activePlayer) return;
    // Restart current track if more than 3s in, mirroring common player UX.
    if (currentTime > 3) {
      get().seek(0);
      return;
    }
    const prevIndex = activeTrackIndex - 1;
    if (prevIndex >= 0) get().selectTrack(prevIndex, true);
  },

  seek: (time) => {
    if (engineRefs.audio) engineRefs.audio.currentTime = time;
    set({ currentTime: time });
  },

  setVolume: (volume) => {
    const clamped = Math.min(1, Math.max(0, volume));
    if (engineRefs.audio) engineRefs.audio.volume = clamped;
    set({ volume: clamped });
  },

  setEqBand: (band, value) => {
    const clamped = Math.min(12, Math.max(-12, value));
    const node = engineRefs[band];
    if (node) node.gain.value = clamped;
    set((state) => ({ eq: { ...state.eq, [band]: clamped } }));
  },

  setPinned: (pos) => set({ pinned: pos }),

  handleTimeUpdate: (currentTime, duration) => set({ currentTime, duration }),

  handleEnded: () => {
    const { activePlayer, activeTrackIndex } = get();
    if (!activePlayer) return;
    if (activeTrackIndex + 1 < activePlayer.tracks.length) {
      get().next();
    } else {
      set({ isPlaying: false, currentTime: 0 });
      get().seek(0);
    }
  },
}));
