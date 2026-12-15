import type { Config } from '@netlify/functions'
import { handleHealth, type Deps } from '../../src/handlers'
import { createBlobStore } from '../../src/store'
import { createRateLimiter } from '../../src/rateLimit'

const deps: Deps = {
  store: createBlobStore(),
  limiter: createRateLimiter({ limit: 30, windowMs: 60_000 }),
  version: process.env.COMMIT_REF ?? 'dev',
}

export default (req: Request) => handleHealth(req, deps)

export const config: Config = { path: '/api/health' }
