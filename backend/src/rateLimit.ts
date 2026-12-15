const PRUNE_THRESHOLD = 1000

export function createRateLimiter(opts: {
  limit: number
  windowMs: number
  now?: () => number
}): { check(key: string): boolean; size(): number } {
  const now = opts.now ?? Date.now
  const hits = new Map<string, { start: number; count: number }>()
  return {
    size: () => hits.size,
    check(key: string): boolean {
      const t = now()
      if (hits.size > PRUNE_THRESHOLD) {
        for (const [k, v] of hits) if (t - v.start >= opts.windowMs) hits.delete(k)
      }
      const entry = hits.get(key)
      if (!entry || t - entry.start >= opts.windowMs) {
        hits.set(key, { start: t, count: 1 })
        return true
      }
      if (entry.count >= opts.limit) return false
      entry.count += 1
      return true
    },
  }
}
