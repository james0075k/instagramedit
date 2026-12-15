import { SITE_URL } from './config'

const PREVIEW = /^https:\/\/deploy-preview-\d+--instagram-photo-pile-up-trend\.netlify\.app$/
const FIXED = new Set([SITE_URL, 'http://localhost:5173', 'http://localhost:8888'])

export function isAllowedOrigin(
  origin: string | null,
  extra: readonly (string | undefined)[] = [],
): boolean {
  if (origin === null) return true
  return FIXED.has(origin) || PREVIEW.test(origin) || extra.includes(origin)
}

function originOf(value: string | undefined): string | null {
  if (!value) return null
  try {
    const o = new URL(value).origin
    return o === 'null' ? null : o
  } catch {
    return null
  }
}

/**
 * Origins the site itself is served from: the request's own origin (draft,
 * branch and permalink deploys, custom domains) plus deploy URLs such as
 * Netlify's URL / DEPLOY_PRIME_URL / DEPLOY_URL.
 */
export function selfOrigins(req: Request, deployUrls: readonly (string | undefined)[] = []): string[] {
  const out: string[] = []
  for (const v of [req.url, ...deployUrls]) {
    const o = originOf(v)
    if (o !== null && !out.includes(o)) out.push(o)
  }
  return out
}

export function json(
  status: number,
  body: unknown,
  origin: string | null,
  extraHeaders: Record<string, string> = {},
  extraAllowed: readonly string[] = [],
): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders,
  }
  if (origin !== null && isAllowedOrigin(origin, extraAllowed)) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-methods'] = 'GET, POST, OPTIONS'
    headers['access-control-allow-headers'] = 'content-type'
    headers['vary'] = 'Origin'
  }
  return new Response(JSON.stringify(body), { status, headers })
}

export async function readJsonBody(
  req: Request,
  maxBytes = 2048,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }> {
  const declared = Number(req.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, status: 413 }
  const buf = new Uint8Array(await req.arrayBuffer())
  if (buf.byteLength > maxBytes) return { ok: false, status: 413 }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buf)) }
  } catch {
    return { ok: false, status: 400 }
  }
}
