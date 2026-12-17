import { INSTAGRAM_HANDLE, INSTAGRAM_URL, MAX_PHOTOS, MIN_PHOTOS } from './config'
import { isAllowedOrigin, json, readJsonBody, selfOrigins } from './http'
import { parseEvent } from './validation'
import type { CounterStore } from './store'

export type Deps = {
  store: CounterStore
  limiter: { check(key: string): boolean }
  version: string
  /** Deploy URLs the site is served from (Netlify URL, DEPLOY_PRIME_URL, DEPLOY_URL). */
  trustedOrigins?: readonly (string | undefined)[]
}

export async function handleHealth(req: Request, deps: Deps): Promise<Response> {
  return json(200, { status: 'ok', version: deps.version }, req.headers.get('origin'))
}

export async function handleConfig(req: Request, _deps: Deps): Promise<Response> {
  return json(
    200,
    {
      instagramHandle: INSTAGRAM_HANDLE,
      instagramUrl: INSTAGRAM_URL,
      minPhotos: MIN_PHOTOS,
      maxPhotos: MAX_PHOTOS,
      features: { stats: true },
    },
    req.headers.get('origin'),
    { 'cache-control': 'public, max-age=300' },
  )
}

export async function handleStats(req: Request, deps: Deps): Promise<Response> {
  return json(200, await deps.store.get(), req.headers.get('origin'), {
    'cache-control': 'public, max-age=30',
  })
}

export async function handleEvents(req: Request, deps: Deps): Promise<Response> {
  const origin = req.headers.get('origin')
  const trusted = selfOrigins(req, deps.trustedOrigins)
  if (!isAllowedOrigin(origin, trusted)) return json(403, { error: 'forbidden' }, null)
  const reply = (status: number, body: unknown) => json(status, body, origin, {}, trusted)
  if (req.method === 'OPTIONS') {
    const headers = reply(200, null).headers
    headers.delete('content-type')
    return new Response(null, { status: 204, headers })
  }
  if (req.method !== 'POST') return reply(405, { error: 'method not allowed' })

  const key = req.headers.get('x-nf-client-connection-ip') ?? 'unknown'
  if (!deps.limiter.check(key)) return reply(429, { error: 'too many requests' })

  const body = await readJsonBody(req)
  if (!body.ok) {
    return reply(body.status, { error: body.status === 413 ? 'payload too large' : 'invalid json' })
  }
  const parsed = parseEvent(body.value)
  if (!parsed.ok) return reply(400, { error: parsed.error })

  const stats = await deps.store.increment(parsed.event.type)
  // A first visit gets the fresh counts back, so the page can show them without a second request.
  return reply(202, parsed.event.type === 'visit' ? { ok: true, stats } : { ok: true })
}
