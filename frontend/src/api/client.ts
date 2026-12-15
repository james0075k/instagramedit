import type { Format } from '../types'

export type EventType = 'video_created' | 'follow_click' | 'upload'

export interface EventData {
  photos?: number
  format?: Format
}

export interface Stats {
  videosCreated: number
  followClicks: number
  uploads: number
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

function isStats(value: unknown): value is Stats {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.videosCreated === 'number' && typeof v.followClicks === 'number' && typeof v.uploads === 'number'
  )
}

/** Resolves null on any failure (network, non-2xx, timeout, bad body). */
export async function getStats(): Promise<Stats | null> {
  try {
    const res = await fetch('/api/stats', { signal: AbortSignal.timeout(STATS_TIMEOUT_MS) })
    if (!res.ok) return null
    const json: unknown = await res.json()
    return isStats(json) ? json : null
  } catch {
    return null
  }
}
