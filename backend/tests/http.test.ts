import { describe, it, expect } from 'vitest'
import { isAllowedOrigin, json, readJsonBody, selfOrigins } from '../src/http'
import { SITE_URL } from '../src/config'

const post = (body: string) => new Request('http://x/api', { method: 'POST', body })

describe('http', () => {
  it('origin allowlist', () => {
    expect(isAllowedOrigin('https://evil.com')).toBe(false)
    expect(isAllowedOrigin(SITE_URL)).toBe(true)
    expect(isAllowedOrigin('https://deploy-preview-12--instagram-photo-pile-up-trend.netlify.app')).toBe(true)
    expect(isAllowedOrigin('https://deploy-preview-x--instagram-photo-pile-up-trend.netlify.app')).toBe(false)
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true)
    expect(isAllowedOrigin('http://localhost:8888')).toBe(true)
    expect(isAllowedOrigin(null)).toBe(true)
  })
  it('origin allowlist accepts extra trusted origins (own origin, deploy URLs)', () => {
    const draft = 'https://abc123--instagram-photo-pile-up-trend.netlify.app'
    expect(isAllowedOrigin(draft)).toBe(false)
    expect(isAllowedOrigin(draft, [draft])).toBe(true)
    expect(isAllowedOrigin('https://evil.com', [draft, '', undefined])).toBe(false)
  })
  it('selfOrigins lists the request origin and deploy URLs, ignoring junk', () => {
    const req = new Request('https://abc123--instagram-photo-pile-up-trend.netlify.app/api/events')
    expect(
      selfOrigins(req, ['https://photos.example.com/', undefined, 'not a url', 'https://x--y.netlify.app']),
    ).toEqual([
      'https://abc123--instagram-photo-pile-up-trend.netlify.app',
      'https://photos.example.com',
      'https://x--y.netlify.app',
    ])
  })
  it('json sets CORS for an extra trusted origin', () => {
    const o = 'https://photos.example.com'
    expect(json(200, {}, o).headers.get('access-control-allow-origin')).toBeNull()
    expect(json(200, {}, o, {}, [o]).headers.get('access-control-allow-origin')).toBe(o)
  })
  it('json sets headers and CORS only for allowed origins', () => {
    const bad = json(200, {}, 'https://evil.com')
    expect(bad.headers.get('access-control-allow-origin')).toBeNull()
    expect(bad.headers.get('cache-control')).toBe('no-store')
    expect(bad.headers.get('content-type')).toContain('application/json')
    const ok = json(201, { a: 1 }, SITE_URL)
    expect(ok.status).toBe(201)
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE_URL)
  })
  it('readJsonBody', async () => {
    expect(await readJsonBody(post('{"a":1}'))).toEqual({ ok: true, value: { a: 1 } })
    expect(await readJsonBody(post('x'.repeat(3000)))).toEqual({ ok: false, status: 413 })
    expect(await readJsonBody(post('{bad'))).toEqual({ ok: false, status: 400 })
  })
})
