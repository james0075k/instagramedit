import { getStore, type Store } from '@netlify/blobs'
import type { EventType } from './validation'

/** `users`: browsers that have opened the site (each counted once, no personal data kept). */
export type Stats = { videosCreated: number; followClicks: number; uploads: number; users: number }

export interface CounterStore {
  get(): Promise<Stats>
  increment(type: EventType): Promise<Stats>
}

const EMPTY: Stats = { videosCreated: 0, followClicks: 0, uploads: 0, users: 0 }
const KEY = 'stats'
const MAX_ATTEMPTS = 3

export function incrementStats(prev: Stats, type: EventType): Stats {
  switch (type) {
    case 'video_created':
      return { ...prev, videosCreated: prev.videosCreated + 1 }
    case 'follow_click':
      return { ...prev, followClicks: prev.followClicks + 1 }
    case 'upload':
      return { ...prev, uploads: prev.uploads + 1 }
    case 'visit':
      return { ...prev, users: prev.users + 1 }
  }
}

export function createMemoryStore(initial: Partial<Stats> = {}): CounterStore {
  let stats: Stats = { ...EMPTY, ...initial }
  return {
    async get() {
      return { ...stats }
    },
    async increment(type) {
      stats = incrementStats(stats, type)
      return { ...stats }
    },
  }
}

function normalize(raw: unknown): Stats {
  const r = (raw ?? {}) as Partial<Record<keyof Stats, unknown>>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
  return {
    videosCreated: n(r.videosCreated),
    followClicks: n(r.followClicks),
    uploads: n(r.uploads),
    users: n(r.users),
  }
}

export function createBlobStore(): CounterStore {
  let cached: Store | undefined
  const store = (): Store => (cached ??= getStore('counters'))

  async function read(): Promise<{ stats: Stats; etag?: string }> {
    const found = await store().getWithMetadata(KEY, { type: 'json' })
    if (!found) return { stats: { ...EMPTY } }
    return { stats: normalize(found.data), etag: found.etag }
  }

  return {
    async get() {
      try {
        return (await read()).stats
      } catch {
        return { ...EMPTY }
      }
    },
    async increment(type) {
      let last: Stats = { ...EMPTY }
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        try {
          const { stats, etag } = await read()
          last = stats
          const next = incrementStats(stats, type)
          const res = await store().setJSON(
            KEY,
            next,
            etag ? { onlyIfMatch: etag } : { onlyIfNew: true },
          )
          if (res.modified) return next
        } catch {
          // fall through and retry
        }
      }
      console.error('[counters] blob write failed')
      return last
    },
  }
}
