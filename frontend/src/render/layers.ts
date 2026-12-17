import type { FrameState } from '../types'
import { INSET_SCALE } from './geometry'
import { holdWindow, type Items } from './timeline'

/**
 * A clip plays wherever it is drawn at least this wide (as a share of the
 * frame width): full-screen, and also once it has shrunk into the next items,
 * down to a small inset. Below it a clip is a few pixels wide, so it is drawn
 * from a still frame and nothing decodes it. At most three clips play at once.
 */
export const LIVE_CLIP_SCALE = 0.05

/** The camera's zoom: 1 when settled, up to 1 / INSET_SCALE as a transition starts. */
export function cameraScaleOf(state: FrameState, n: number): number {
  const top = Math.min(Math.max(0, Math.floor(state.index)), n - 1)
  if (top <= 0 || state.progress >= 1) return 1
  const nz = state.nudge?.[0] ?? 0
  return Math.max(1, (1 / INSET_SCALE) ** (1 - Math.max(0, state.progress)) * (1 + nz))
}

/** Each drawn layer, outer first, with its on-screen scale, down to minScale. */
export function layerScales(state: FrameState, n: number, minScale: number): { index: number; scale: number }[] {
  if (n <= 0) return []
  const top = Math.min(Math.max(0, Math.floor(state.index)), n - 1)
  const out: { index: number; scale: number }[] = []
  let scale = cameraScaleOf(state, n)
  for (let i = top; i >= 0 && scale > minScale; i--) {
    out.push({ index: i, scale })
    scale *= INSET_SCALE
  }
  return out
}

/**
 * Where in its clip item i is at tMs (ms), or -1 before it first goes
 * full-screen. It plays whole from the start while full-screen, then keeps
 * playing in a loop once it has shrunk.
 */
export function loopClipMs(tMs: number, i: number, items: Items, scale: number, clipMs: number): number {
  const rel = tMs - holdWindow(i, items, scale).start
  if (rel < 0 || clipMs <= 0) return -1
  return rel % clipMs
}

/**
 * The clips playing at tMs, each with its time in the clip (ms), and the next
 * clip to start, which the preview loads ahead so it begins without a stall.
 */
export function liveClipsAt<T extends { id: string; clip?: { clipMs: number } }>(
  tMs: number,
  items: readonly T[],
  holds: readonly number[],
  scale: number,
  state: FrameState,
): { live: { item: T; index: number; ms: number }[]; next: T | null } {
  const live: { item: T; index: number; ms: number }[] = []
  for (const { index } of layerScales(state, items.length, LIVE_CLIP_SCALE)) {
    const clip = items[index].clip
    if (!clip) continue
    const ms = loopClipMs(tMs, index, holds, scale, clip.clipMs)
    if (ms >= 0) live.push({ item: items[index], index, ms })
  }
  let next: T | null = null
  for (let i = 0; i < items.length && !next; i++) {
    if (items[i].clip && holdWindow(i, holds, scale).start > tMs) next = items[i]
  }
  return { live, next }
}
