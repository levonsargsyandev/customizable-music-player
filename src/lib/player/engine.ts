// Non-reactive singleton holding the actual DOM/Web Audio nodes.
// Deliberately kept OUT of the Zustand store — these are imperative handles,
// not state we want to trigger React re-renders when they change identity.
// One JS module instance exists per browsing context (per tab / per iframe
// document), so the admin app and an embedded player never share these refs.
export interface EngineRefs {
  audio: HTMLAudioElement | null;
  ctx: AudioContext | null;
  bass: BiquadFilterNode | null;
  mid: BiquadFilterNode | null;
  treble: BiquadFilterNode | null;
  analyser: AnalyserNode | null;
  sourceCreated: boolean;
}

export const engineRefs: EngineRefs = {
  audio: null,
  ctx: null,
  bass: null,
  mid: null,
  treble: null,
  analyser: null,
  sourceCreated: false,
};

// AudioContext must be created/resumed from a user gesture (autoplay policy).
// Guards createMediaElementSource() to run exactly once per <audio> element
// — calling it twice throws, and React StrictMode double-invokes effects.
export function ensureAudioGraph(audio: HTMLAudioElement) {
  if (engineRefs.sourceCreated) return;
  engineRefs.sourceCreated = true;

  const ctx = new AudioContext();
  const source = ctx.createMediaElementSource(audio);

  const bass = ctx.createBiquadFilter();
  bass.type = "lowshelf";
  bass.frequency.value = 200;

  const mid = ctx.createBiquadFilter();
  mid.type = "peaking";
  mid.frequency.value = 1000;
  mid.Q.value = 1;

  const treble = ctx.createBiquadFilter();
  treble.type = "highshelf";
  treble.frequency.value = 4000;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;

  source.connect(bass).connect(mid).connect(treble).connect(analyser).connect(ctx.destination);

  engineRefs.audio = audio;
  engineRefs.ctx = ctx;
  engineRefs.bass = bass;
  engineRefs.mid = mid;
  engineRefs.treble = treble;
  engineRefs.analyser = analyser;
}
