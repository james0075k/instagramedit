import type { FrameState } from '../types';
import { easeInOutCubic } from './easing';

export const HOLD_FIRST_MS = 900;
export const TRANSITION_MS = 500;
export const HOLD_MS = 450;
export const HOLD_LAST_MS = 1200;

function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(2, Math.max(0.5, scale));
}

export function totalDurationMs(n: number, scale: number): number {
  const s = clampScale(scale);
  if (n <= 0) return 0;
  if (n === 1) return (HOLD_FIRST_MS + HOLD_LAST_MS) * s;
  return (
    (HOLD_FIRST_MS + (n - 1) * TRANSITION_MS + Math.max(0, n - 2) * HOLD_MS + HOLD_LAST_MS) * s
  );
}

export function photoSettledAtMs(i: number, n: number, scale: number): number {
  const s = clampScale(scale);
  if (i <= 0 || n <= 1) return 0;
  return (HOLD_FIRST_MS + i * TRANSITION_MS + (i - 1) * HOLD_MS) * s;
}

export function frameAt(tMs: number, n: number, scale: number): FrameState {
  if (n <= 1) return { index: 0, progress: 1 };
  const s = clampScale(scale);
  const total = totalDurationMs(n, s);
  const t = Math.min(total, Math.max(0, tMs));
  for (let i = 1; i < n; i++) {
    const start = photoSettledAtMs(i, n, s) - TRANSITION_MS * s;
    const settled = photoSettledAtMs(i, n, s);
    if (t < start) return { index: i - 1, progress: 1 };
    if (t < settled) {
      return { index: i, progress: easeInOutCubic((t - start) / (TRANSITION_MS * s)) };
    }
  }
  return { index: n - 1, progress: 1 };
}
