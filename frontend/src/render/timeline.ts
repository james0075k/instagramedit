import type { FrameState } from '../types';
import { smoothstep } from './easing';

/**
 * The pile-up timing, matched to the trend's reels: each item holds
 * full-screen for a beat (a photo) or for its trimmed clip (a video), then the
 * camera pulls back out of it in a stop-motion zoom (a fixed number of held
 * steps, not a smooth glide), with small camera nudges on the in-between
 * steps. Transitions alternate between two lengths so the rhythm does not feel
 * mechanical.
 *
 * Every function takes either the item count (all photos) or the list of
 * per-item holds from `holdsFor`, in real milliseconds.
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

/** A single photo is shown for this long (before scaling). */
const SINGLE_MS = 2 * PAUSE_MS + TRANSITION_MS[0];

export type Items = number | readonly number[];

function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(2, Math.max(0.5, scale));
}

function transitionMs(i: number, s: number): number {
  return TRANSITION_MS[i % TRANSITION_MS.length] * s;
}

/**
 * Hold per item, in real ms: photos hold the scaled beat; a video holds for
 * its clip length at real speed (the duration slider does not speed up clips).
 */
export function holdsFor(items: readonly { clipMs?: number }[], scale: number): number[] {
  const s = clampScale(scale);
  return items.map((it) => (it.clipMs !== undefined && it.clipMs > 0 ? it.clipMs : PAUSE_MS * s));
}

function holdsOf(items: Items, s: number): readonly number[] {
  return typeof items === 'number' ? new Array<number>(Math.max(0, items)).fill(PAUSE_MS * s) : items;
}

export function totalDurationMs(items: Items, scale: number): number {
  const s = clampScale(scale);
  const holds = holdsOf(items, s);
  const n = holds.length;
  if (n <= 0) return 0;
  if (n === 1) return typeof items === 'number' ? SINGLE_MS * s : Math.max(holds[0], SINGLE_MS * s);
  let total = 0;
  for (let i = 0; i < n; i++) total += holds[i];
  for (let i = 0; i < n - 1; i++) total += transitionMs(i, s);
  return total;
}

/** When item i-1 has finished landing inside item i (0 for the first item). */
export function photoSettledAtMs(i: number, items: Items, scale: number): number {
  const s = clampScale(scale);
  const holds = holdsOf(items, s);
  const n = holds.length;
  if (i <= 0 || n <= 1) return 0;
  const last = Math.min(i, n - 1);
  let t = 0;
  for (let k = 0; k < last; k++) t += holds[k] + transitionMs(k, s);
  return t;
}

/** Start and end (real ms) of item i's full-screen hold. */
export function holdWindow(i: number, items: Items, scale: number): { start: number; end: number } {
  const s = clampScale(scale);
  const holds = holdsOf(items, s);
  const start = photoSettledAtMs(i, holds, s);
  return { start, end: start + (holds[i] ?? 0) };
}

export function frameAt(tMs: number, items: Items, scale: number): FrameState {
  const s = clampScale(scale);
  const holds = holdsOf(items, s);
  const n = holds.length;
  if (n <= 1) return { index: 0, progress: 1 };
  const t = Math.min(totalDurationMs(holds, s), Math.max(0, tMs));
  let cursor = 0;
  for (let i = 0; i < n - 1; i++) {
    cursor += holds[i];
    if (t < cursor) return { index: i, progress: 1 };
    const len = transitionMs(i, s);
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

/**
 * Which moment of item i's clip is on screen at tMs, in ms from the clip's
 * trimmed start: 0 before its hold, the live position during it, and the clip
 * length after it (its last frame stays nested in the later items).
 */
export function clipTimeAt(tMs: number, i: number, items: Items, scale: number): number {
  const s = clampScale(scale);
  const holds = holdsOf(items, s);
  const { start, end } = holdWindow(i, holds, s);
  return Math.min(end - start, Math.max(0, tMs - start));
}

/** holdsFor, straight from the editor's items. */
export function itemHolds(items: readonly { clip?: { clipMs: number } }[], scale: number): number[] {
  return holdsFor(items.map((p) => ({ clipMs: p.clip?.clipMs })), scale);
}

