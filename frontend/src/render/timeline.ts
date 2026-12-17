import type { FrameState } from '../types';
import { smoothstep } from './easing';

/**
 * The pile-up timing, matched to the trend's reels: each photo holds
 * full-screen for a short beat, then the camera pulls back out of it in a
 * stop-motion zoom (a fixed number of held steps, not a smooth glide), with
 * small camera nudges on the in-between steps. Transitions alternate between
 * two lengths so the rhythm does not feel mechanical.
 */
export const PAUSE_MS = 180;
export const TRANSITION_MS: readonly number[] = [1215, 1350];
export const TRANSITION_STEPS = 12;

/** [zoom, x, y] nudges, as fractions of the frame, cycled over the in-between steps. */
export const CAMERA_NUDGES: readonly (readonly [number, number, number])[] = [
  [0.03, 0, 0],
  [0, 0.009, -0.005],
  [-0.026, -0.004, 0.007],
  [0, 0, 0],
  [0.017, -0.008, -0.006],
  [0, 0.005, 0.009],
  [-0.018, 0, -0.004],
];

/** A single photo is shown for this long. */
const SINGLE_MS = 2 * PAUSE_MS + TRANSITION_MS[0];

function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(2, Math.max(0.5, scale));
}

function transitionMs(i: number): number {
  return TRANSITION_MS[i % TRANSITION_MS.length];
}

export function totalDurationMs(n: number, scale: number): number {
  const s = clampScale(scale);
  if (n <= 0) return 0;
  if (n === 1) return SINGLE_MS * s;
  let total = n * PAUSE_MS;
  for (let i = 0; i < n - 1; i++) total += transitionMs(i);
  return total * s;
}

/** When photo i-1 has finished landing inside photo i (0 for the first photo). */
export function photoSettledAtMs(i: number, n: number, scale: number): number {
  const s = clampScale(scale);
  if (i <= 0 || n <= 1) return 0;
  const last = Math.min(i, n - 1);
  let t = last * PAUSE_MS;
  for (let k = 0; k < last; k++) t += transitionMs(k);
  return t * s;
}

export function frameAt(tMs: number, n: number, scale: number): FrameState {
  if (n <= 1) return { index: 0, progress: 1 };
  const s = clampScale(scale);
  const t = Math.min(totalDurationMs(n, s), Math.max(0, tMs)) / s;
  let cursor = 0;
  for (let i = 0; i < n - 1; i++) {
    cursor += PAUSE_MS;
    if (t < cursor) return { index: i, progress: 1 };
    const len = transitionMs(i);
    if (t < cursor + len) {
      const next = i + 1;
      const step = Math.min(TRANSITION_STEPS, Math.floor(((t - cursor) * TRANSITION_STEPS) / len));
      const progress = smoothstep(step / TRANSITION_STEPS);
      if (step === 0 || step === TRANSITION_STEPS) return { index: next, progress };
      const nudge = CAMERA_NUDGES[(step + (next - 1) * 3 - 1) % CAMERA_NUDGES.length];
      return { index: next, progress, nudge };
    }
    cursor += len;
  }
  return { index: n - 1, progress: 1 };
}
