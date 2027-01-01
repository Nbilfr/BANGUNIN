/**
 * Volume booster for the watch player.
 *
 * `<video>.volume` is capped at 1.0. Above 100% the element's sound is routed
 * once through Web Audio: source → gain → limiter (DynamicsCompressor) →
 * hard clip → speakers. The gain lifts quiet mixes; the limiter squashes the
 * lifted peaks just under full scale, and a two-point WaveShaper guarantees no
 * sample leaves above 1.0, so the output stays clean instead of clipping.
 *
 * The graph is only created when the user really asks for >100%, because
 * createMediaElementSource() can only be called once per element and changes
 * how the element outputs audio (locking volume control to the graph).
 *
 * iPhone/iPad Safari are left at 100%: element volume is read-only there and
 * routing a media element through Web Audio can break AirPlay/background audio.
 */

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

const MAX_VOLUME = 2;
const STORAGE_KEY = "bangunin:volume";

/**
 * Limiter: threshold 0 dB, hard knee, 20:1, 3 ms attack (lets the leading
 * edge of a transient through), 250 ms release. Threshold 0 dB means Chromium's
 * built-in makeup gain is exactly 1 (no colouring of below-full-scale audio).
 */
const LIMITER = { threshold: 0, knee: 0, ratio: 20, attack: 0.003, release: 0.25 };

export interface VolumeGraph {
  context: AudioContext;
  gain: GainNode;
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_VOLUME, Math.max(0, value));
}

function audioContextCtor(): typeof AudioContext | null {
  if (typeof window.AudioContext === "function") return window.AudioContext;
  if (typeof window.webkitAudioContext === "function") return window.webkitAudioContext;
  return null;
}

/** Phones running iOS cannot boost via Web Audio without side effects. */
export function volumeBoostSupported(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return false;
  // iPadOS 13+ reports a desktop Mac UA; touch points expose it.
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return false;
  return audioContextCtor() !== null;
}

export function maxVolume(): number {
  return volumeBoostSupported() ? MAX_VOLUME : 1;
}

export function readStoredVolume(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return 1;
    // Restoring >100% would route audio into a suspended AudioContext before
    // any user gesture, which is silent. Keep restore at 100%; boost is opt-in.
    return Math.min(1, clampVolume(Number(raw)));
  } catch {
    return 1;
  }
}

export function storeVolume(value: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Math.round(value * 100) / 100));
  } catch {
    /* private mode / quota: playback is unaffected */
  }
}

export function createVolumeGraph(video: HTMLVideoElement): VolumeGraph | null {
  const Ctor = audioContextCtor();
  if (!Ctor) return null;
  try {
    const context = new Ctor();
    const source = context.createMediaElementSource(video);

    const gain = context.createGain();
    gain.gain.value = 1;

    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = LIMITER.threshold;
    limiter.knee.value = LIMITER.knee;
    limiter.ratio.value = LIMITER.ratio;
    limiter.attack.value = LIMITER.attack;
    limiter.release.value = LIMITER.release;

    // Hard clip at ±1.0 for whatever slips past the limiter's 3 ms attack.
    const clip = context.createWaveShaper();
    clip.curve = new Float32Array([-1, 1]);
    clip.oversample = "none";

    source.connect(gain);
    gain.connect(limiter);
    limiter.connect(clip);
    clip.connect(context.destination);

    return { context, gain };
  } catch {
    return null;
  }
}

/** Set the graph gain smoothly (avoids clicks when dragging the slider). */
export function applyGraphVolume(graph: VolumeGraph, value: number): void {
  const target = clampVolume(value);
  const now = graph.context.currentTime;
  graph.gain.gain.cancelScheduledValues(now);
  graph.gain.gain.setTargetAtTime(target, now, 0.02);
  if (graph.context.state === "suspended") void graph.context.resume().catch(() => {});
}
