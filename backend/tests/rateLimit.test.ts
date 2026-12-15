import { describe, it, expect } from 'vitest'
import { createRateLimiter } from '../src/rateLimit'

describe('createRateLimiter', () => {
  it('limits per key and resets after the window', () => {
    let t = 1000
    const rl = createRateLimiter({ limit: 30, windowMs: 60_000, now: () => t })
    for (let i = 0; i < 30; i++) expect(rl.check('a')).toBe(true)
    expect(rl.check('a')).toBe(false)
    expect(rl.check('b')).toBe(true)
    t += 60_000
    expect(rl.check('a')).toBe(true)
  })

  it('prunes expired keys so memory stays bounded', () => {
    let t = 0
    const rl = createRateLimiter({ limit: 1, windowMs: 1000, now: () => t })
    for (let i = 0; i < 1500; i++) rl.check(`k${i}`)
    t += 1000
    rl.check('fresh') // triggers prune of expired entries
    expect(rl.size()).toBeLessThanOrEqual(1001)
    expect(rl.size()).toBe(1)
  })
})
