import { describe, it, expect } from 'vitest'
import { isAllowedOrigin, json, readJsonBody } from '../src/http'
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
