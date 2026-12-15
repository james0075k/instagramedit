import { INSTAGRAM_HANDLE, INSTAGRAM_URL, MAX_PHOTOS, MIN_PHOTOS } from './config'
import { isAllowedOrigin, json, readJsonBody } from './http'
import { parseEvent } from './validation'
import type { CounterStore } from './store'

export type Deps = {
  store: CounterStore
  limiter: { check(key: string): boolean }
  version: string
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
  if (!isAllowedOrigin(origin)) return json(403, { error: 'forbidden' }, null)
  if (req.method === 'OPTIONS') {
    const headers = json(200, null, origin).headers
    headers.delete('content-type')
    return new Response(null, { status: 204, headers })
  }
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' }, origin)

  const key = req.headers.get('x-nf-client-connection-ip') ?? 'unknown'
  if (!deps.limiter.check(key)) return json(429, { error: 'too many requests' }, origin)

  const body = await readJsonBody(req)
  if (!body.ok) {
    return json(body.status, { error: body.status === 413 ? 'payload too large' : 'invalid json' }, origin)
  }
  const parsed = parseEvent(body.value)
  if (!parsed.ok) return json(400, { error: parsed.error }, origin)

  await deps.store.increment(parsed.event.type)
  return json(202, { ok: true }, origin)
}
