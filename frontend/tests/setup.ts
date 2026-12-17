import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest globals are off, so Testing Library cannot register its own auto-cleanup.
afterEach(() => {
  cleanup()
})

// Under a full parallel run, lazy chunks (the thumbnail strip, the follow modal) can take over a second to load.
configure({ asyncUtilTimeout: 5000 })
