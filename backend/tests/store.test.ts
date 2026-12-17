import { describe, it, expect } from 'vitest'
import { createMemoryStore, incrementStats } from '../src/store'

describe('store', () => {
  it('increments follow_click twice', async () => {
    const s = createMemoryStore()
    await s.increment('follow_click')
    const r = await s.increment('follow_click')
    expect(r).toEqual({ videosCreated: 0, followClicks: 2, uploads: 0, users: 0 })
    expect(await s.get()).toEqual(r)
  })
  it('maps event types', async () => {
    const s = createMemoryStore({ videosCreated: 5 })
    expect((await s.increment('video_created')).videosCreated).toBe(6)
    expect((await s.increment('upload')).uploads).toBe(1)
  })
  it('incrementStats is pure', () => {
    const prev = { videosCreated: 0, followClicks: 0, uploads: 0, users: 0 }
    expect(incrementStats(prev, 'upload').uploads).toBe(1)
    expect(prev.uploads).toBe(0)
  })
})
