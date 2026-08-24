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
    const state = get();
    if (state.activePlayer?.id !== player.id) {
      set({ activePlayer: player });
      return;
    }

    // Reconcile by track id, not index — a delete/reorder elsewhere shifts
    // indices without changing which track is actually loaded in <audio>.
    const currentTrack = state.activePlayer.tracks[state.activeTrackIndex];
    const newIndex = currentTrack ? player.tracks.findIndex((t) => t.id === currentTrack.id) : -1;

    if (newIndex !== -1) {
      // Still there (maybe at a new index) — swap in the fresh data without
      // touching the <audio> element, so playback isn't interrupted.
      set({ activePlayer: player, activeTrackIndex: newIndex });
      return;
    }

    // The loaded track itself is gone (deleted, or there never was one) —
    // its URL no longer resolves, so the <audio> element must stop pointing
    // at it instead of silently continuing to play (or later erroring on) a
    // file the tracklist no longer even lists.
    const audio = engineRefs.audio;
    if (player.tracks.length === 0) {
      audio?.pause();
      audio?.removeAttribute("src");
      set({ activePlayer: player, activeTrackIndex: 0, isPlaying: false, currentTime: 0, duration: 0 });
      return;
    }
    const fallbackIndex = Math.min(state.activeTrackIndex, player.tracks.length - 1);
    const wasPlaying = state.isPlaying;
    set({ activePlayer: player, activeTrackIndex: fallbackIndex, currentTime: 0, isPlaying: wasPlaying });
    applyTrack(player, fallbackIndex, wasPlaying);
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
    // Identity is by track id, not just index+player — a delete followed by
    // a new upload/recording can leave a *different* track sitting at the
    // same index, and merely toggling play/pause would keep playing
    // whatever stale (possibly now-deleted) file was already loaded there.
    const currentTrack = isSamePlayer ? activePlayer.tracks[activeTrackIndex] : undefined;
    const requestedTrack = player.tracks[index];
    const isSameTrack = isSamePlayer && index === activeTrackIndex && currentTrack?.id === requestedTrack?.id;

    if (isSameTrack) {
      set({ activePlayer: player });
      get().toggle();
      return;
    }
    // Always (re)load from the freshly-passed `player`/index — never
    // delegate to selectTrack() here, which would read the store's own
    // (possibly stale) activePlayer instead of what was just clicked.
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
