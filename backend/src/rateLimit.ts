export function createRateLimiter(opts: {
  limit: number
  windowMs: number
  now?: () => number
}): { check(key: string): boolean } {
  const now = opts.now ?? Date.now
  const hits = new Map<string, { start: number; count: number }>()
  return {
    check(key: string): boolean {
      const t = now()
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
