import type { Format } from '../types'

export type EventType = 'video_created' | 'follow_click' | 'upload' | 'visit'

export interface EventData {
  photos?: number
  format?: Format
}

export interface Stats {
  videosCreated: number
  followClicks: number
  uploads: number
  /** Browsers that have opened the site, each counted once. */
  users: number
}

const STATS_TIMEOUT_MS = 3000

/** Fire-and-forget analytics. Never throws and never needs to be awaited. */
export function trackEvent(type: EventType, data?: EventData): void {
  try {
    const body: Record<string, unknown> = { type }
    if (data?.photos !== undefined) body.photos = data.photos
    if (data?.format !== undefined) body.format = data.format
    const pending = fetch('/api/events', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    pending.catch(() => {})
  } catch {
    // The backend is optional; ignore every failure.
  }
}

function toStats(value: unknown): Stats | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (typeof v.videosCreated !== 'number' || typeof v.followClicks !== 'number' || typeof v.uploads !== 'number') return null
  // An older backend has no user count yet.
  return { videosCreated: v.videosCreated, followClicks: v.followClicks, uploads: v.uploads, users: typeof v.users === 'number' ? v.users : 0 }
}

/** Resolves null on any failure (network, non-2xx, timeout, bad body). */
export async function getStats(): Promise<Stats | null> {
  try {
    const res = await fetch('/api/stats', { signal: AbortSignal.timeout(STATS_TIMEOUT_MS) })
    if (!res.ok) return null
    return toStats(await res.json())
  } catch {
    return null
  }
}

/**
 * Counts this browser as a user (once) and resolves the fresh counts, or null
 * on any failure. Sends nothing but the event name.
 */
export async function countVisit(): Promise<Stats | null> {
  try {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'visit' }),
      signal: AbortSignal.timeout(STATS_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const body = (await res.json()) as { stats?: unknown }
    return toStats(body?.stats)
  } catch {
    return null
  }
}
