import type { Config } from '@netlify/functions'
import { handleEvents, type Deps } from '../../src/handlers'
import { createBlobStore } from '../../src/store'
import { createRateLimiter } from '../../src/rateLimit'

const deps: Deps = {
  store: createBlobStore(),
  limiter: createRateLimiter({ limit: 30, windowMs: 60_000 }),
  version: process.env.COMMIT_REF ?? 'dev',
  trustedOrigins: [process.env.URL, process.env.DEPLOY_PRIME_URL, process.env.DEPLOY_URL],
}

export default (req: Request) => handleEvents(req, deps)

export const config: Config = { path: '/api/events' }
