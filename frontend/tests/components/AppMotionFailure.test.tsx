import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

// The animation engine chunk fails to load (offline, stale hashed chunk after a deploy).
vi.mock('../../src/motionFeatures', () => {
  throw new Error('chunk load failed')
})
vi.mock('../../src/photos/samples', () => ({ createSamplePhotos: vi.fn().mockResolvedValue([]) }))
vi.mock('../../src/export/exportVideo', () => ({ exportVideo: vi.fn(), canExportQuality: vi.fn().mockResolvedValue(false) }))

let media: MockMediaQuery
beforeEach(() => {
  localStorage.clear()
  media = mockMatchMedia(true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })))
})
afterEach(() => {
  cleanup()
  media.restore()
  vi.unstubAllGlobals()
})

describe('App when the motion features fail to load', () => {
  it('never leaves the editor panels hidden', async () => {
    render(<App />)
    await screen.findByText('Timing')
    await waitFor(() => {
      // Re-query each time: the layout remounts once the failure is detected.
      const panels = screen.getByText('Timing').closest('section')!.parentElement!.querySelectorAll<HTMLElement>('section')
      expect(panels.length).toBeGreaterThan(0)
      for (const el of panels) {
        expect(Number(el.style.opacity || 1)).toBeGreaterThan(0.99)
      }
    }, { timeout: 4000 })
  })
})
