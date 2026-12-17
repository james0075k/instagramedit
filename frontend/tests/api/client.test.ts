import { afterEach, describe, expect, it, vi } from 'vitest'
import { getStats, trackEvent } from '../../src/api/client'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('getStats', () => {
  it('resolves null when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')))
    await expect(getStats()).resolves.toBeNull()
  })

  it('resolves null on a 500 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })))
    await expect(getStats()).resolves.toBeNull()
  })

  it('resolves null when the request times out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('timeout', 'TimeoutError')))
        })
      }),
    )
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const c = new AbortController()
      setTimeout(() => c.abort(), 5)
      return c.signal
    })
    await expect(getStats()).resolves.toBeNull()
  })

  it('resolves null on a malformed body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ nope: true })))
    await expect(getStats()).resolves.toBeNull()
  })

  it('returns stats on success', async () => {
    const stats = { videosCreated: 5, followClicks: 2, uploads: 9, users: 4 }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(stats)))
    await expect(getStats()).resolves.toEqual(stats)
  })

  it('reads an older backend without a user count as 0 users', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ videosCreated: 5, followClicks: 2, uploads: 9 })))
    await expect(getStats()).resolves.toEqual({ videosCreated: 5, followClicks: 2, uploads: 9, users: 0 })
  })
})

describe('trackEvent', () => {
  it('does not throw when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('blocked')))
    expect(() => trackEvent('video_created', { photos: 3, format: 'vertical' })).not.toThrow()
    await Promise.resolve()
  })

  it('does not throw when fetch throws synchronously', () => {
    vi.stubGlobal('fetch', () => {
      throw new Error('sync')
    })
    expect(() => trackEvent('follow_click')).not.toThrow()
  })

  it('posts JSON with keepalive', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
    vi.stubGlobal('fetch', fetchMock)
    trackEvent('video_created', { photos: 4, format: 'horizontal' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/events')
    expect(init.method).toBe('POST')
    expect(init.keepalive).toBe(true)
    expect(init.headers).toEqual({ 'content-type': 'application/json' })
    expect(JSON.parse(init.body as string)).toEqual({ type: 'video_created', photos: 4, format: 'horizontal' })
  })
})
