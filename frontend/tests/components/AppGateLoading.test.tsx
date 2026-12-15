import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { createSamplePhotos } from '../../src/photos/samples'
import type { Photo } from '../../src/types'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

const gate = vi.hoisted(() => {
  const state = { release: () => {}, fail: false, loads: 0 }
  const promise = new Promise<void>((resolve) => (state.release = resolve))
  return { state, promise }
})

// The gate chunk is held back (or fails) until the test says otherwise.
vi.mock('../../src/gate/FollowGateModal', async (importOriginal) => {
  gate.state.loads++
  await gate.promise
  if (gate.state.fail) throw new Error('chunk load failed')
  return importOriginal()
})
vi.mock('../../src/photos/samples', () => ({ createSamplePhotos: vi.fn() }))
vi.mock('../../src/export/exportVideo', () => ({ exportVideo: vi.fn(), canExportQuality: vi.fn().mockResolvedValue(false) }))

const fakePhoto = (i: number): Photo => ({
  id: `s${i}`,
  name: `Sample ${i + 1}`,
  file: null,
  preview: { width: 160, height: 120, close: vi.fn() } as unknown as ImageBitmap,
  width: 1600,
  height: 1200,
  landing: { x: 80, y: 80 },
  sample: true,
})

const noop = () =>
  new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : () => undefined),
    set(t, k, v) {
      t[k] = v
      return true
    },
  }) as unknown as CanvasRenderingContext2D

let media: MockMediaQuery
beforeEach(() => {
  localStorage.clear()
  media = mockMatchMedia(true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => noop()) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  )
  vi.mocked(createSamplePhotos).mockResolvedValue([0, 1, 2].map(fakePhoto))
})
afterEach(() => {
  cleanup()
  media.restore()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('follow gate chunk loading', () => {
  it('shows the failure message, clears the busy state and opens nothing when the chunk cannot load', async () => {
    gate.state.fail = true
    const user = userEvent.setup()
    render(<App />)
    const download = screen.getByRole('button', { name: 'Download video' })
    await waitFor(() => expect(download).toBeEnabled())
    await user.click(download)
    expect(download).toHaveAttribute('aria-busy', 'true')
    gate.state.release()
    expect(
      await screen.findByText('Could not open the download step. Please check your connection and try again.'),
    ).toBeInTheDocument()
    await waitFor(() => expect(download).not.toHaveAttribute('aria-busy'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(download).toBeEnabled()
  })
})
