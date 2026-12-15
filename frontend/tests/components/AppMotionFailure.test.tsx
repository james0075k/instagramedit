import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { exportVideo } from '../../src/export/exportVideo'
import { createSamplePhotos } from '../../src/photos/samples'
import type { Photo } from '../../src/types'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

// The animation engine chunk fails to load (offline, stale hashed chunk after a deploy).
vi.mock('../../src/motionFeatures', () => {
  throw new Error('chunk load failed')
})
vi.mock('../../src/photos/samples', () => ({ createSamplePhotos: vi.fn() }))
vi.mock('../../src/export/exportVideo', () => ({ exportVideo: vi.fn(), canExportQuality: vi.fn() }))

function fakePhoto(i: number): Photo {
  return {
    id: `s${i}`,
    name: `Sample ${i + 1}`,
    file: null,
    preview: { width: 160, height: 120, close: vi.fn() } as unknown as ImageBitmap,
    width: 1600,
    height: 1200,
    landing: { x: 80, y: 80 },
    sample: true,
  }
}

function noopContext(): CanvasRenderingContext2D {
  return new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
    set(target, key, value) {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
}

let media: MockMediaQuery
beforeEach(() => {
  localStorage.clear()
  media = mockMatchMedia(true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => noopContext()) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  )
  vi.mocked(createSamplePhotos).mockResolvedValue([0, 1, 2].map(fakePhoto))
  vi.mocked(exportVideo).mockReset()
})
afterEach(() => {
  cleanup()
  media.restore()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const opaque = (el: HTMLElement) => Number(el.style.opacity || 1) > 0.99

/** Waits until the failed feature load has switched the app to its static (always visible) mode. */
async function renderWithMotionFailed() {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByText('Timing')
  await waitFor(
    () => {
      const panels = screen.getByText('Timing').closest('section')!.parentElement!.querySelectorAll<HTMLElement>('section')
      expect(panels.length).toBeGreaterThan(0)
      for (const el of panels) expect(opaque(el)).toBe(true)
    },
    { timeout: 4000 },
  )
  const download = screen.getByRole('button', { name: 'Download video' })
  await waitFor(() => expect(download).toBeEnabled())
  return { user, download }
}

describe('App when the motion features fail to load', () => {
  it('never leaves the editor panels hidden', async () => {
    await renderWithMotionFailed()
  })

  it('shows the follow modal', async () => {
    const { user, download } = await renderWithMotionFailed()
    await user.click(download)
    const dialog = await screen.findByRole('dialog', { name: 'One last step' })
    expect(opaque(dialog)).toBe(true)
  })

  it('shows export progress and a status toast, and both can go away', async () => {
    localStorage.setItem('ppu:followed', '1')
    let reject!: (e: Error) => void
    vi.mocked(exportVideo).mockImplementation(() => new Promise((_, r) => (reject = r)))
    const { user, download } = await renderWithMotionFailed()
    await user.click(download)
    const card = await screen.findByRole('group', { name: 'Making your video' })
    expect(opaque(card)).toBe(true)
    reject(new Error('boom'))
    const toast = await screen.findByText('Something went wrong while making your video. Please try again.')
    expect(opaque(toast)).toBe(true)
    // No exit animation without the engine, so the card is removed immediately.
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Making your video' })).toBeNull())
  })

  it('shows the theme icon after toggling the theme', async () => {
    const { user } = await renderWithMotionFailed()
    await user.click(screen.getByRole('button', { name: /^Theme:/ }))
    const icon = screen.getByRole('button', { name: /^Theme:/ }).querySelector('span') as HTMLElement
    expect(opaque(icon)).toBe(true)
  })
})
