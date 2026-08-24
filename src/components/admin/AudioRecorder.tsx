"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Circle, Loader2, Mic, Square } from "lucide-react";
import { uploadTrackFile } from "@/lib/player/uploadTrack";

// MediaRecorder's actual output container depends on the browser — webm/opus
// in Chrome & Firefox, mp4/aac in Safari. Feature-detect at record time
// rather than assuming one; all of these are accepted by the same
// transcode pipeline manual uploads go through (see audioFormats.ts).
const RECORDING_MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

// Matches the shared playback EQ's bar count (components/player/Visualizer.tsx).
const VISUALIZER_BAR_COUNT = 40;

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return RECORDING_MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes("webm")) return ".webm";
  if (mimeType.includes("mp4")) return ".mp4";
  if (mimeType.includes("ogg")) return ".ogg";
  return ".webm";
}

function formatElapsed(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// Safe to call even if the recorder is already inactive (double-stop) or
// null — MediaRecorder.stop() throws InvalidStateError in that case.
function safeStop(recorder: MediaRecorder | null) {
  if (!recorder || recorder.state === "inactive") return;
  try {
    recorder.stop();
  } catch {
    // Already stopping/inactive — nothing to do.
  }
}

type Phase = "idle" | "recording" | "saving";

interface AudioRecorderProps {
  playerId: string;
  // Pre-computed "Untitled" / "Untitled N" name for the next recording —
  // becomes both the filename and, via the same title-from-filename
  // fallback every upload uses, the track's title.
  suggestedTitle: string;
  disabled?: boolean;
  onSaved: () => void;
  // Fires true the instant Record is clicked — covering the whole
  // record-then-save lifecycle, not just the recording itself — and false
  // once saving finishes (or the recording is discarded/interrupted
  // before ever reaching save). `title` is passed only on the true
  // transition so the caller can reserve that name immediately, before
  // the actual save request round-trips.
  onActiveChange?: (active: boolean, title?: string) => void;
}

export default function AudioRecorder({ playerId, suggestedTitle, disabled, onSaved, onActiveChange }: AudioRecorderProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  // Only set once an actual getUserMedia attempt fails with "no such
  // device" — NOT derived from enumerateDevices() alone. Safari/iOS omit
  // audioinput entries from enumerateDevices() entirely until permission
  // has been granted at least once for the origin, so gating solely on
  // that list would leave the button permanently, unrecoverably disabled
  // for every first-time Safari visitor even with a real mic attached.
  const [confirmedNoDevice, setConfirmedNoDevice] = useState(false);
  const [starting, setStarting] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stopping, setStopping] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveStage, setSaveStage] = useState<"uploading" | "processing">("uploading");

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef("");
  // True only once handleFinish runs — everything else (Discard, an
  // involuntary interruption, an unmount) leaves this false, so the
  // recorder's own onstop defaults to discarding rather than saving.
  const keepRecordingRef = useRef(false);
  // Mirrors `stopping` state for use inside onstop, which is a closure
  // bound once in handleStart and can fire long after — reading React
  // state directly there would see whatever it was at bind time, not now.
  const stoppingRef = useRef(false);
  // Set by onerror so onstop (which the spec fires right after an error,
  // per the MediaRecorder error-event steps) doesn't clobber onerror's
  // specific message with its own generic "interrupted" one.
  const hadErrorRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Flipped false on unmount so an in-flight onstop (fired asynchronously,
  // possibly after the component is gone) can't call setState or hand off
  // an abandoned recording to be saved.
  const mountedRef = useRef(true);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === "audioinput");
      setDevices(inputs);
      if (inputs.length > 0) setConfirmedNoDevice(false);
      setSelectedDeviceId((prev) => (prev && inputs.some((d) => d.deviceId === prev) ? prev : (inputs[0]?.deviceId ?? "")));
    } catch {
      // Leave whatever device list we already had — enumeration failing
      // isn't proof there's no microphone.
    }
  }, []);

  useEffect(() => {
    refreshDevices();
    const md = navigator.mediaDevices;
    md?.addEventListener?.("devicechange", refreshDevices);
    return () => md?.removeEventListener?.("devicechange", refreshDevices);
  }, [refreshDevices]);

  // Permission can also be granted out-of-band — the browser's own site
  // settings UI, a different tab — without ever firing "devicechange" or
  // going through this component's own getUserMedia call. Re-checking on
  // tab focus/visibility catches that so the idle picker doesn't keep
  // showing generic "Microphone N" labels indefinitely.
  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === "visible") refreshDevices();
    };
    document.addEventListener("visibilitychange", handler);
    window.addEventListener("focus", handler);
    return () => {
      document.removeEventListener("visibilitychange", handler);
      window.removeEventListener("focus", handler);
    };
  }, [refreshDevices]);

  const releaseResources = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerRef.current !== null) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
    recorderRef.current = null;
  }, []);

  // If this component unmounts (nav away) mid-recording: mark it discarded
  // first so a still-pending onstop won't save it, ask the recorder to
  // stop itself (not just the raw tracks — ending the tracks alone still
  // asynchronously fires the same recorder's own dataavailable/stop later,
  // which is exactly the abandoned-recording leak this guards against),
  // then release everything else.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      keepRecordingRef.current = false;
      safeStop(recorderRef.current);
      releaseResources();
    };
  }, [releaseResources]);

  const drawVisualizer = useCallback(() => {
    const analyser = analyserRef.current;
    const canvas = canvasRef.current;
    if (!analyser || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    // Thin, tightly-packed rounded bars — matches the shared playback EQ's
    // proportions (see components/player/Visualizer.tsx) so the recording
    // meter and the "now playing" one read as the same design.
    const gap = width * 0.006;
    const barWidth = (width - gap * (VISUALIZER_BAR_COUNT - 1)) / VISUALIZER_BAR_COUNT;
    const usableBins = Math.floor(data.length * 0.75); // low/mid bins read as more musically active

    for (let i = 0; i < VISUALIZER_BAR_COUNT; i++) {
      const binIndex = Math.floor((i / VISUALIZER_BAR_COUNT) * usableBins);
      const value = data[binIndex] / 255;
      const barHeight = Math.max(height * 0.08, value * height);
      const x = i * (barWidth + gap);
      const y = height - barHeight;
      ctx.fillStyle = `rgba(255,255,255,${0.25 + value * 0.65})`;
      const radius = Math.min(barWidth / 2, 3);
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barWidth, barHeight, radius);
      } else {
        ctx.rect(x, y, barWidth, barHeight);
      }
      ctx.fill();
    }

    rafRef.current = requestAnimationFrame(drawVisualizer);
  }, []);

  // Runs after Finish, once there's a real recording to persist — kept
  // entirely separate from TrackManager's own upload-progress list, with
  // its own "Saving recording… / Processing…" state, per its own request
  // to not conflate the two.
  const finishSaving = useCallback(
    async (blob: Blob, filename: string) => {
      setPhase("saving");
      setSaveStage("uploading");
      setSaveProgress(0);
      const result = await uploadTrackFile(
        playerId,
        filename,
        blob,
        (pct) => mountedRef.current && setSaveProgress(pct),
        () => mountedRef.current && setSaveStage("processing"),
      );
      if (!mountedRef.current) return;
      if (result.ok) {
        onSaved();
      } else {
        setError(result.error ?? "Failed to save the recording.");
      }
      setPhase("idle");
      onActiveChange?.(false);
      refreshDevices();
    },
    [playerId, onSaved, onActiveChange, refreshDevices],
  );

  const handleStart = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Recording isn't supported in this browser.");
      return;
    }
    const mimeType = pickSupportedMimeType();
    if (!mimeType) {
      setError("Recording isn't supported in this browser.");
      return;
    }

    setStarting(true);
    // Signal "busy" to the parent immediately, not after the permission
    // prompt resolves — the prompt doesn't block page interaction, so
    // waiting would leave other actions (manual upload, rename, delete)
    // usable for as long as the user takes to respond to it.
    onActiveChange?.(true, suggestedTitle);
    try {
      // Create (and start unlocking) the AudioContext before anything else
      // — still perfectly synchronous with the click that triggered this
      // handler (an async function's body runs synchronously up to its
      // first `await`). Some browsers, Safari in particular, only honor an
      // autoplay-gesture unlock if resume() is called before an `await`
      // breaks the direct line back to the click; calling it only after
      // getUserMedia's own permission prompt resolves is often too late.
      // Track it via the ref immediately too, so a throw anywhere below
      // still gets it closed by the catch block instead of leaking an open
      // context (and its mic indicator) on a failed attempt.
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const earlyResume = audioCtx.resume().catch(() => {});

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        audioCtx.close().catch(() => {});
        audioCtxRef.current = null;
        return;
      }
      streamRef.current = stream;
      // Device labels (and, on Safari/iOS, the device list itself) are
      // blank until permission is granted — refresh now that it has been.
      refreshDevices();

      await earlyResume;
      // Belt-and-braces: some browsers create a new AudioContext already
      // suspended, or don't fully honor the first resume() call — without
      // one that actually lands, the analyser never processes any data and
      // the live EQ stays flat.
      if (audioCtx.state === "suspended") await audioCtx.resume().catch(() => {});
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);
      // Web Audio's graph is pulled from the destination backwards each
      // render quantum — a node with no path (direct or indirect) to the
      // destination is never actually processed in some engines, so
      // getByteFrequencyData would just keep returning zeros forever,
      // which is exactly what a flat/invisible EQ looks like. Route
      // through a near-silent gain node so the analyser is part of the
      // live graph without playing the mic back out loud (which would also
      // risk audible feedback/echo through open speakers) — a gain of
      // exactly 0, rather than merely very small, risks some engines
      // optimizing the whole branch away as "provably silent," which would
      // defeat the point.
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0.0001;
      analyser.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      analyserRef.current = analyser;

      chunksRef.current = [];
      keepRecordingRef.current = false;
      stoppingRef.current = false;
      hadErrorRef.current = false;
      mimeTypeRef.current = mimeType;
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128_000 });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onerror = () => {
        keepRecordingRef.current = false;
        hadErrorRef.current = true;
        if (!mountedRef.current) return;
        setError("A recording error occurred — the recording was discarded. Please try again.");
      };
      recorder.onstop = () => {
        const shouldKeep = keepRecordingRef.current;
        const wasDeliberate = stoppingRef.current;
        const hadError = hadErrorRef.current;
        const blob = new Blob(chunksRef.current, { type: mimeTypeRef.current });
        const filename = `${suggestedTitle}${extensionForMimeType(mimeTypeRef.current)}`;
        chunksRef.current = [];
        const wasMounted = mountedRef.current;
        releaseResources();
        if (!wasMounted) return;

        setStopping(false);
        stoppingRef.current = false;
        setElapsed(0);

        if (shouldKeep && blob.size > 0) {
          finishSaving(blob, filename);
          return;
        }
        setPhase("idle");
        onActiveChange?.(false);
        refreshDevices();
        // onerror already set a specific message — don't clobber it with a
        // generic one (the spec fires "stop" right after "error").
        if (hadError) {
          // no-op
        } else if (shouldKeep) {
          // Finish was clicked, but the encoder never flushed any data —
          // e.g. Finish clicked immediately after Record.
          setError("Recording was too short to save. Please try again.");
        } else if (!wasDeliberate) {
          setError("Recording was interrupted (microphone disconnected?) — discarded. You can start a new one.");
        }
      };
      recorderRef.current = recorder;

      recorder.start();
      setPhase("recording");
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
      rafRef.current = requestAnimationFrame(drawVisualizer);
    } catch (err) {
      // Clean up anything this attempt already set up (an open
      // AudioContext, a live mic stream) before it failed partway through
      // — otherwise a failed attempt leaks a stream (mic indicator light
      // staying on) or an AudioContext that the next attempt never reuses.
      releaseResources();
      if (!mountedRef.current) return;
      onActiveChange?.(false);
      const name = (err as DOMException)?.name;
      if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
        setError("Microphone access was denied. Allow it in your browser's site settings to record.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError" || name === "DevicesNotFoundError") {
        setError("No microphone detected. Connect one and try again.");
        setConfirmedNoDevice(true);
      } else {
        setError("Couldn't start recording. Please try again.");
      }
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }, [selectedDeviceId, suggestedTitle, onActiveChange, releaseResources, drawVisualizer, refreshDevices, finishSaving]);

  const handleFinish = useCallback(() => {
    setStopping(true);
    stoppingRef.current = true;
    keepRecordingRef.current = true;
    safeStop(recorderRef.current);
  }, []);

  const handleDiscard = useCallback(() => {
    setStopping(true);
    stoppingRef.current = true;
    keepRecordingRef.current = false;
    safeStop(recorderRef.current);
  }, []);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center gap-2 text-sm text-white/70">
        <Mic className="h-4 w-4" />
        Record a track
      </div>

      {phase === "idle" && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            disabled={disabled || confirmedNoDevice || starting}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-sm text-white/80 disabled:opacity-50"
          >
            {devices.length === 0 ? (
              <option value="">{confirmedNoDevice ? "No microphone detected" : "Default microphone"}</option>
            ) : (
              devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={handleStart}
            disabled={disabled || confirmedNoDevice || starting}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Circle className="h-3.5 w-3.5 fill-red-500 text-red-500" />
            {starting ? "Starting…" : "Record"}
          </button>
        </div>
      )}

      {phase === "recording" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums text-red-400">
              <Circle className="h-2.5 w-2.5 animate-pulse fill-red-500 text-red-500" />
              {formatElapsed(elapsed)}
            </span>
            <canvas ref={canvasRef} width={600} height={32} className="h-8 min-w-0 flex-1" />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleFinish}
              disabled={stopping}
              className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Square className="h-3.5 w-3.5" fill="currentColor" />
              Finish
            </button>
            <button
              type="button"
              onClick={handleDiscard}
              disabled={stopping}
              className="rounded-lg px-3 py-1.5 text-sm text-white/50 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {phase === "saving" && (
        <div className="flex items-center gap-2 text-sm text-white/70">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          {saveStage === "uploading" ? `Saving recording… ${saveProgress}%` : "Processing recording…"}
        </div>
      )}

      {error && (
        <p className="flex items-center gap-1.5 text-xs text-white/70">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
          {error}
        </p>
      )}
      {confirmedNoDevice && !error && (
        <p className="flex items-center gap-1.5 text-xs text-white/50">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          No microphone detected. Connect one to record.
        </p>
      )}
    </div>
  );
}
