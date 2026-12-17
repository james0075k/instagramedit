import { describe, it, expect } from 'vitest'
import { handleHealth, handleConfig, handleStats, handleEvents, type Deps } from '../src/handlers'
import { createMemoryStore } from '../src/store'
import { createRateLimiter } from '../src/rateLimit'
import { INSTAGRAM_URL } from '../src/config'

const ORIGIN = 'https://2026igrecap.netlify.app'

function deps(): Deps {
  return {
    store: createMemoryStore(),
    limiter: createRateLimiter({ limit: 30, windowMs: 60_000 }),
    version: 'test',
  }
}

function post(body: unknown, origin: string | null = ORIGIN, ip = '1.2.3.4'): Request {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-nf-client-connection-ip': ip,
  }
  if (origin) headers.origin = origin
  return new Request('http://localhost/api/events', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('handleHealth', () => {
  it('returns ok and version', async () => {
    const res = await handleHealth(new Request('http://localhost/api/health'), deps())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', version: 'test' })
  })
})

describe('handleConfig', () => {
  it('returns public config with cache header', async () => {
    const res = await handleConfig(new Request('http://localhost/api/config'), deps())
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=300')
    const body = (await res.json()) as Record<string, unknown>
    expect(body.maxPhotos).toBe(50)
    expect(body.minPhotos).toBe(2)
    expect(body.instagramUrl).toBe(INSTAGRAM_URL)
    expect(body.features).toEqual({ stats: true })
  })
})

describe('handleStats', () => {
  it('returns current counts', async () => {
    const d = deps()
    await d.store.increment('video_created')
    const res = await handleStats(new Request('http://localhost/api/stats'), d)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=30')
    expect(await res.json()).toEqual({ videosCreated: 1, followClicks: 0, uploads: 0, users: 0 })
  })
})

describe('handleEvents', () => {
  it('accepts a valid event and increments', async () => {
    const d = deps()
    const res = await handleEvents(post({ type: 'video_created', photos: 5 }), d)
    expect(res.status).toBe(202)
    expect(await res.json()).toEqual({ ok: true })
    expect((await d.store.get()).videosCreated).toBe(1)
  })

  it('counts a visit as a user and sends back the fresh counts', async () => {
    const d = deps()
    await handleEvents(post({ type: 'video_created' }), d)
    const res = await handleEvents(post({ type: 'visit' }), d)
    expect(res.status).toBe(202)
    expect(await res.json()).toEqual({ ok: true, stats: { videosCreated: 1, followClicks: 0, uploads: 0, users: 1 } })
  })

  it('rejects a disallowed origin without changing the store', async () => {
    const d = deps()
    const res = await handleEvents(post({ type: 'video_created' }, 'https://evil.com'), d)
    expect(res.status).toBe(403)
    expect((await d.store.get()).videosCreated).toBe(0)
  })

  it('accepts its own origin on a draft deploy URL', async () => {
    const d = deps()
    const draft = 'https://65a1b2c3--2026igrecap.netlify.app'
    const req = new Request(`${draft}/api/events`, {
      method: 'POST',
      headers: { origin: draft, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'upload' }),
    })
    expect((await handleEvents(req, d)).status).toBe(202)
  })

  it('accepts a custom domain listed in trustedOrigins', async () => {
    const d = { ...deps(), trustedOrigins: ['https://photos.example.com'] }
    const res = await handleEvents(post({ type: 'upload' }, 'https://photos.example.com'), d)
    expect(res.status).toBe(202)
    expect(res.headers.get('access-control-allow-origin')).toBe('https://photos.example.com')
    const bad = await handleEvents(post({ type: 'upload' }, 'https://evil.com'), d)
    expect(bad.status).toBe(403)
  })

  it('rate limits the 31st request', async () => {
    const d = deps()
    for (let i = 0; i < 30; i++) {
      expect((await handleEvents(post({ type: 'upload' }), d)).status).toBe(202)
    }
    expect((await handleEvents(post({ type: 'upload' }), d)).status).toBe(429)
  })

  it('answers preflight with 204', async () => {
    const req = new Request('http://localhost/api/events', {
      method: 'OPTIONS',
      headers: { origin: ORIGIN },
    })
    const res = await handleEvents(req, deps())
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN)
  })

  it('rejects GET with 405', async () => {
    const res = await handleEvents(new Request('http://localhost/api/events'), deps())
    expect(res.status).toBe(405)
  })

  it('returns 400 for invalid JSON and invalid events, 413 for large bodies', async () => {
    const d = deps()
    expect((await handleEvents(post('not json'), d)).status).toBe(400)
    const bad = await handleEvents(post({ type: 'nope' }), d)
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ error: 'invalid event' })
    expect((await handleEvents(post({ type: 'upload', pad: 'x'.repeat(5000) }), d)).status).toBe(413)
  })
})
