import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { createSamplePhotos } from '../../src/photos/samples'
import { loadPhotos } from '../../src/photos/load'
import { canExportQuality, exportVideo, type ExportOptions } from '../../src/export/exportVideo'
import { triggerDownload } from '../../src/export/download'
import { clearSession, loadSession, peekSession, saveSession } from '../../src/session/sessionStore'
import type { SavedSession } from '../../src/session/sessionStore'
import type { Photo } from '../../src/types'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

vi.mock('../../src/photos/samples', () => ({ createSamplePhotos: vi.fn() }))
vi.mock('../../src/photos/load', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/photos/load')>()),
  loadPhotos: vi.fn(),
}))
vi.mock('../../src/session/sessionStore', () => ({
  peekSession: vi.fn(async () => null),
  loadSession: vi.fn(async () => null),
  saveSession: vi.fn(async () => undefined),
  clearSession: vi.fn(async () => undefined),
}))
vi.mock('../../src/export/exportVideo', () => ({ exportVideo: vi.fn(), canExportQuality: vi.fn() }))
vi.mock('../../src/export/download', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/export/download')>()),
  triggerDownload: vi.fn(),
}))

function fakePhoto(i: number, sample: boolean, file: File | null = null): Photo {
  return {
    id: `${sample ? 's' : 'u'}${i}-${Math.random().toString(36).slice(2)}`,
    name: file?.name ?? `Sample ${i + 1}`,
    file,
    preview: { width: 160, height: 120, close: vi.fn() } as unknown as ImageBitmap,
    width: 1600,
    height: 1200,
    landing: { x: 80, y: 80 },
    sample,
  }
}

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

// jsdom has no canvas: hand out a context whose every method is a no-op.
function noopContext(): CanvasRenderingContext2D {
  return new Proxy({} as Record<string | symbol, unknown>, {
    get(target, key) {
      if (key in target) return target[key]
      return () => undefined
    },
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
  vi.mocked(createSamplePhotos).mockImplementation(async () => [0, 1, 2].map((i) => fakePhoto(i, true)))
  vi.mocked(loadPhotos).mockImplementation(async (files: File[], start: number) => ({
    photos: files.map((f, k) => fakePhoto(start + k, false, f)),
    rejected: [],
  }))
  vi.mocked(canExportQuality).mockResolvedValue(true)
  vi.mocked(peekSession).mockReset().mockResolvedValue(null)
  vi.mocked(loadSession).mockReset().mockResolvedValue(null)
  vi.mocked(saveSession).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearSession).mockReset().mockResolvedValue(undefined)
  vi.mocked(exportVideo).mockReset()
  vi.mocked(triggerDownload).mockReset()
})

afterEach(() => {
  // Unmount before the canvas stub is restored, so no late draw reaches jsdom's getContext.
  cleanup()
  media.restore()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderReady() {
  const user = userEvent.setup()
  render(<App />)
  const download = screen.getByRole('button', { name: 'Download video' })
  await waitFor(() => expect(download).toBeEnabled())
  return { user, download }
}

const thumbs = () => screen.getAllByRole('button', { name: /^Photo \d+ of \d+/ })

describe('App', () => {
  it('renders the sample state with Download enabled and exactly one h1', async () => {
    await renderReady()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Instagram Photo Pile Up Trend')
    expect(screen.getByRole('link', { name: /Made by James/ })).toHaveAttribute(
      'href',
      'https://www.instagram.com/james.oo.7/',
    )
    expect(screen.getByText('Add 2 to 50 photos')).toBeInTheDocument()
    await waitFor(() => expect(thumbs()).toHaveLength(3))
    expect(document.body.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('uploading 3 files replaces the samples and announces it', async () => {
    const { user } = await renderReady()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 photos added'))
    expect(vi.mocked(loadPhotos)).toHaveBeenCalledWith(expect.any(Array), 0, expect.any(Function))
    expect(vi.mocked(loadPhotos).mock.calls[0][0]).toHaveLength(3)
    expect(thumbs()).toHaveLength(3)
    expect(thumbs()[0]).toHaveAccessibleName(/a\.jpg/)
    expect(screen.getByRole('button', { name: 'Back to sample photos' })).toBeInTheDocument()
  })

  it('removing photos until 1 remains disables Download', async () => {
    const { user, download } = await renderReady()
    await user.click(thumbs()[0])
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(thumbs()).toHaveLength(2)
    expect(download).toBeEnabled()
    await user.click(thumbs()[0])
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(thumbs()).toHaveLength(1)
    expect(download).toBeDisabled()
  })

  it('Download without the follow flag opens the modal', async () => {
    const { user, download } = await renderReady()
    await user.click(download)
    expect(await screen.findByRole('dialog', { name: 'One last step' })).toBeInTheDocument()
    expect(exportVideo).not.toHaveBeenCalled()
  })

  it('Download with the follow flag calls exportVideo directly', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockResolvedValue({
      blob: new Blob(['v']),
      mime: 'video/mp4',
      ext: 'mp4',
      usedFallback: false,
      quality: 'hd',
    })
    const { user, download } = await renderReady()
    await user.click(download)
    await waitFor(() => expect(exportVideo).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog', { name: 'One last step' })).toBeNull()
    await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
  })

  it('disables editing during a pending export and Cancel aborts and re-enables', async () => {
    localStorage.setItem('ppu:followed', '1')
    let signal: AbortSignal | undefined
    vi.mocked(exportVideo).mockImplementation(
      (o: ExportOptions) =>
        new Promise((_, reject) => {
          signal = o.signal
          o.signal.addEventListener('abort', () => reject(new DOMException('Export cancelled', 'AbortError')))
        }),
    )
    const { user, download } = await renderReady()
    await user.click(thumbs()[0])
    await user.click(download)
    await waitFor(() => expect(exportVideo).toHaveBeenCalled())

    const upload = screen.getByRole('button', { name: 'Upload photos' })
    const remove = screen.getByRole('button', { name: 'Remove' })
    const horizontal = screen.getByRole('radio', { name: 'Horizontal' })
    const vertical = screen.getByRole('radio', { name: 'Vertical' })
    const duration = screen.getByRole('slider', { name: 'Duration' })
    for (const el of [upload, remove, horizontal, vertical, duration]) expect(el).toBeDisabled()
    expect(download).toBeDisabled()

    const progress = screen.getByRole('group', { name: 'Making your video' })
    await user.click(within(progress).getByRole('button', { name: 'Cancel' }))
    expect(signal?.aborted).toBe(true)
    await waitFor(() => expect(upload).toBeEnabled())
    for (const el of [remove, horizontal, vertical, duration]) expect(el).toBeEnabled()
    expect(screen.getByRole('status')).not.toHaveTextContent(/went wrong/)
  })

  it('a second download with an unchanged fingerprint reuses the file', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockResolvedValue({
      blob: new Blob(['v']),
      mime: 'video/mp4',
      ext: 'mp4',
      usedFallback: false,
      quality: 'hd',
    })
    const { user, download } = await renderReady()
    await user.click(download)
    await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(download).toBeEnabled())
    await user.click(download)
    await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(2))
    expect(exportVideo).toHaveBeenCalledTimes(1)
  })

  it('a failed 4K export retries once in HD and says so', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo)
      .mockRejectedValueOnce(new Error('encoder'))
      .mockResolvedValueOnce({ blob: new Blob(['v']), mime: 'video/mp4', ext: 'mp4', usedFallback: false, quality: 'hd' })
    const { user, download } = await renderReady()
    await waitFor(() => expect(screen.getByRole('radio', { name: '4K' })).toBeEnabled(), { timeout: 4000 })
    await user.click(screen.getByRole('radio', { name: '4K' }))
    await user.click(download)
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('4K was not possible on this device, made an HD video instead.'),
    )
    expect(vi.mocked(exportVideo).mock.calls[1][0].settings.quality).toBe('hd')
    expect(triggerDownload).toHaveBeenCalledTimes(1)
  })

  it('shows the generic error when an HD export fails', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockRejectedValue(new Error('boom'))
    const { user, download } = await renderReady()
    await user.click(download)
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Something went wrong while making your video. Please try again.',
      ),
    )
    await act(async () => {})
    expect(download).toBeEnabled()
  })

  it('selecting a photo shows the landing hint, the last one says it is final', async () => {
    const { user } = await renderReady()
    await user.click(thumbs()[0])
    expect(screen.getByText('Drag the highlighted photo, or use the Horizontal and Vertical sliders, to choose where it lands.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Photo 1 is highlighted inside photo 2/ })).toHaveAttribute('tabindex', '0')
    await user.click(thumbs()[2])
    expect(screen.getByText('This is the final photo.')).toBeInTheDocument()
  })

  it('disables 4K when the device cannot encode it', async () => {
    vi.mocked(canExportQuality).mockResolvedValue(false)
    await renderReady()
    await waitFor(() => expect(screen.getByRole('radio', { name: '4K' })).toBeDisabled())
  })
})

describe('App review fixes', () => {
  function dropFiles(files: File[]) {
    const ev = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files } })
    act(() => {
      window.dispatchEvent(ev)
    })
  }

  it('on phones a fixed dock holds playback and Download', async () => {
    media.restore()
    const original = window.matchMedia
    window.matchMedia = ((q: string) =>
      ({
        matches: q.includes('max-width: 640px'),
        media: q,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList) as typeof window.matchMedia
    try {
      render(<App />)
      const dock = screen.getByRole('region', { name: 'Playback and download' })
      await waitFor(() => expect(within(dock).getByRole('button', { name: 'Download' })).toBeEnabled())
      expect(within(dock).getByRole('slider', { name: 'Timeline' })).toBeInTheDocument()
      expect(screen.getAllByRole('slider', { name: 'Timeline' })).toHaveLength(1)
    } finally {
      cleanup()
      window.matchMedia = original
      media = mockMatchMedia(true)
    }
  })

  it('photos uploaded before the samples resolve are not hidden by the skeleton', async () => {
    vi.mocked(createSamplePhotos).mockImplementation(() => new Promise<Photo[]>(() => undefined))
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('img', { name: 'Loading sample photos' })).toBeInTheDocument()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(screen.getByRole('img', { name: /Live preview/ })).toBeInTheDocument())
    expect(screen.queryByRole('img', { name: 'Loading sample photos' })).toBeNull()
  })

  it('late-arriving samples are closed, never shown, when user photos already exist', async () => {
    let resolve!: (p: Photo[]) => void
    vi.mocked(createSamplePhotos).mockImplementation(() => new Promise<Photo[]>((r) => (resolve = r)))
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(thumbs()).toHaveLength(2))
    const late = [0, 1, 2].map((i) => fakePhoto(i, true))
    await act(async () => resolve(late))
    await waitFor(() => late.forEach((p) => expect(p.preview.close).toHaveBeenCalled()))
    expect(thumbs()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Back to sample/ })).toBeNull()
  })

  it('closes the sample bitmaps when the app unmounts', async () => {
    const made = [0, 1, 2].map((i) => fakePhoto(i, true))
    vi.mocked(createSamplePhotos).mockResolvedValue(made)
    const { unmount } = render(<App />)
    await waitFor(() => expect(thumbs()).toHaveLength(3))
    made.forEach((p) => expect(p.preview.close).not.toHaveBeenCalled())
    unmount()
    await waitFor(() => made.forEach((p) => expect(p.preview.close).toHaveBeenCalled()))
  })

  it('Download is aria-busy while the follow modal chunk loads', async () => {
    const { user, download } = await renderReady()
    await user.click(download)
    expect(await screen.findByRole('dialog', { name: 'One last step' })).toBeInTheDocument()
    await waitFor(() => expect(download).not.toHaveAttribute('aria-busy'))
  })

  it('page drops are ignored while the follow modal is open', async () => {
    const { user, download } = await renderReady()
    dropFiles([jpeg('d.jpg'), jpeg('f.jpg')])
    await waitFor(() => expect(loadPhotos).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(download).toBeEnabled())
    await user.click(download)
    expect(screen.getByRole('dialog', { name: 'One last step' })).toBeInTheDocument()
    dropFiles([jpeg('e.jpg')])
    await act(async () => {})
    expect(loadPhotos).toHaveBeenCalledTimes(1)
  })

  it('keeps Back to sample photos after every user photo is removed', async () => {
    const { user } = await renderReady()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(thumbs()[0]).toHaveAccessibleName(/a\.jpg/))
    await user.click(thumbs()[0])
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryAllByRole('button', { name: /^Photo \d+ of \d+/ })).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Back to sample photos' }))
    expect(thumbs()).toHaveLength(3)
  })

  it('the canvas is not editable during an export', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockImplementation(() => new Promise(() => undefined))
    const { user, download } = await renderReady()
    await user.click(thumbs()[0])
    expect(screen.getByRole('img', { name: /highlighted/ })).toHaveAttribute('tabindex', '0')
    await user.click(download)
    await waitFor(() => expect(exportVideo).toHaveBeenCalled())
    const canvas = screen.getByRole('img', { name: 'Live preview of your photo pile up video' })
    expect(canvas).toHaveAttribute('tabindex', '-1')
  })

  it('an upload while a photo is selected still starts playback', async () => {
    const { user } = await renderReady()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(thumbs()[0]).toHaveAccessibleName(/a\.jpg/))
    await user.click(thumbs()[0])
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('c.jpg')])
    await waitFor(() => expect(thumbs()).toHaveLength(3))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument())
    expect(thumbs()[0]).toHaveAttribute('aria-pressed', 'false')
  })
})

function onPhone() {
  media.restore()
  const original = window.matchMedia
  window.matchMedia = ((q: string) =>
    ({
      matches: q.includes('max-width: 640px'),
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList) as typeof window.matchMedia
  return () => {
    cleanup()
    window.matchMedia = original
    media = mockMatchMedia(true)
  }
}

const mp4 = (quality: 'hd' | '4k' = 'hd') => ({
  blob: new Blob(['v'], { type: 'video/mp4' }),
  mime: 'video/mp4',
  ext: 'mp4' as const,
  usedFallback: false,
  quality,
})

function useSaved(s: SavedSession) {
  vi.mocked(peekSession).mockResolvedValue({ count: s.entries.length, savedAt: Date.now(), settings: s.settings })
  vi.mocked(loadSession).mockResolvedValue(s)
}

async function exportOnPhone(share: (data: ShareData) => Promise<void>) {
  localStorage.setItem('ppu:followed', '1')
  vi.mocked(exportVideo).mockResolvedValue(mp4())
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => true) })
  Object.defineProperty(navigator, 'share', { configurable: true, value: share })
  const user = userEvent.setup()
  render(<App />)
  const dock = screen.getByRole('region', { name: 'Playback and download' })
  const dl = within(dock).getByRole('button', { name: 'Download' })
  await waitFor(() => expect(dl).toBeEnabled())
  await user.click(dl)
  await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
  return { user, shareButton: await screen.findByRole('button', { name: 'Save or share' }) }
}

function forgetShare() {
  delete (navigator as { canShare?: unknown }).canShare
  delete (navigator as { share?: unknown }).share
}

describe('App final review fixes', () => {
  it('shows import progress on the upload button and announces the start', async () => {
    let step!: (done: number) => void
    let finish!: () => void
    vi.mocked(loadPhotos).mockImplementation(
      (files: File[], start: number, onProgress?: (d: number, t: number) => void) =>
        new Promise((resolve) => {
          step = (d) => onProgress?.(d, files.length)
          finish = () => resolve({ photos: files.map((f, k) => fakePhoto(start + k, false, f)), rejected: [] })
        }),
    )
    const { user } = await renderReady()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Adding 3 photos...'))
    expect(screen.getByRole('button', { name: 'Adding 1 of 3' })).toBeDisabled()
    await act(async () => step(1))
    expect(screen.getByRole('button', { name: 'Adding 2 of 3' })).toBeDisabled()
    await act(async () => step(2))
    expect(screen.getByRole('button', { name: 'Adding 3 of 3' })).toBeInTheDocument()
    await act(async () => finish())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Upload photos' })).toBeEnabled())
  })

  it('labels a 4K export that the encoder made in HD as HD', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockResolvedValue(mp4('hd'))
    const { user, download } = await renderReady()
    await waitFor(() => expect(screen.getByRole('radio', { name: '4K' })).toBeEnabled(), { timeout: 4000 })
    await user.click(screen.getByRole('radio', { name: '4K' }))
    await user.click(download)
    await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
    expect(vi.mocked(triggerDownload).mock.calls[0][1]).toBe('photo-pile-up-horizontal-hd.mp4')
    expect(screen.getByRole('status')).toHaveTextContent('4K was not possible on this device, made an HD video instead.')
  })

  it('says Checking... for 4K until the probe resolves', async () => {
    let resolveProbe!: (ok: boolean) => void
    vi.mocked(canExportQuality).mockImplementation(() => new Promise((r) => (resolveProbe = r)))
    await renderReady()
    const k4 = screen.getByRole('radio', { name: '4K' })
    expect(k4).toBeDisabled()
    expect(k4).toHaveAccessibleDescription('Checking...')
    expect(document.body.textContent).not.toContain('Not supported on this device')
    await waitFor(() => expect(canExportQuality).toHaveBeenCalled(), { timeout: 4000 })
    await act(async () => resolveProbe(false))
    expect(k4).toHaveAccessibleDescription('Not supported on this device')
  })

  it('focuses Cancel when an export starts and returns focus to Download after', async () => {
    localStorage.setItem('ppu:followed', '1')
    let finish!: () => void
    vi.mocked(exportVideo).mockImplementation(() => new Promise((r) => (finish = () => r(mp4()))))
    const { user, download } = await renderReady()
    await user.click(download)
    const progress = await screen.findByRole('group', { name: 'Making your video' })
    await waitFor(() => expect(within(progress).getByRole('button', { name: 'Cancel' })).toHaveFocus())
    await waitFor(() => expect(exportVideo).toHaveBeenCalled())
    await act(async () => finish())
    await waitFor(() => expect(download).toHaveFocus())
  })

  it('disables playback and pauses while exporting', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockImplementation(() => new Promise(() => undefined))
    const { user, download } = await renderReady()
    await user.click(download)
    await waitFor(() => expect(exportVideo).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
    expect(screen.getByRole('slider', { name: 'Timeline' })).toBeDisabled()
  })

  it('on phones the top bar has no second Download button', async () => {
    const restore = onPhone()
    try {
      render(<App />)
      const dock = screen.getByRole('region', { name: 'Playback and download' })
      await waitFor(() => expect(within(dock).getByRole('button', { name: 'Download' })).toBeEnabled())
      expect(within(screen.getByRole('banner')).queryByRole('button', { name: /Download/ })).toBeNull()
    } finally {
      restore()
    }
  })

  it('on phones offers Save or share after an export when files can be shared', async () => {
    localStorage.setItem('ppu:followed', '1')
    vi.mocked(exportVideo).mockResolvedValue(mp4())
    const share = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => true) })
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })
    const restore = onPhone()
    try {
      const user = userEvent.setup()
      render(<App />)
      const dock = screen.getByRole('region', { name: 'Playback and download' })
      const dl = within(dock).getByRole('button', { name: 'Download' })
      await waitFor(() => expect(dl).toBeEnabled())
      expect(screen.queryByRole('button', { name: 'Save or share' })).toBeNull()
      await user.click(dl)
      await waitFor(() => expect(triggerDownload).toHaveBeenCalledTimes(1))
      await user.click(await screen.findByRole('button', { name: 'Save or share' }))
      expect(share).toHaveBeenCalledTimes(1)
      const files = (share.mock.calls[0] as unknown as [{ files: File[] }])[0].files
      expect(files[0].name).toBe('photo-pile-up-horizontal-hd.mp4')
      expect(files[0].type).toBe('video/mp4')
    } finally {
      restore()
      delete (navigator as { canShare?: unknown }).canShare
      delete (navigator as { share?: unknown }).share
    }
  })

  it('offers to restore a saved session, and restoring applies photos, landings and settings', async () => {
    const files = [jpeg('r1.jpg'), jpeg('r2.jpg')]
    useSaved({
      entries: [
        { key: 'k1', file: files[0], landing: { x: 12, y: 34 } },
        { key: 'k2', file: files[1], landing: { x: 56, y: 78 } },
      ],
      settings: { ...DEFAULT_SETTINGS, format: 'vertical', quality: 'hd', durationScale: 1.5, textLeft: 'Back', textRight: '' },
    })
    const { user } = await renderReady()
    const restoreBtn = await screen.findByRole('button', { name: 'Restore your last 2 photos' })
    // Only the metadata is read to offer the restore; the photos wait for the tap.
    expect(loadSession).not.toHaveBeenCalled()
    await user.click(restoreBtn)
    await waitFor(() => expect(thumbs()[0]).toHaveAccessibleName(/r1\.jpg/))
    expect(vi.mocked(loadPhotos).mock.calls[0][0]).toEqual(files)
    expect(thumbs()).toHaveLength(2)
    expect(screen.getByRole('radio', { name: 'Vertical' })).toBeChecked()
    expect(screen.getByDisplayValue('Back')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Restore your last/ })).toBeNull()
    // The restored landing is saved back as is.
    await waitFor(() => expect(saveSession).toHaveBeenCalled(), { timeout: 3000 })
    const saved = vi.mocked(saveSession).mock.calls.at(-1)![0]
    expect(saved.map((p) => p.landing)).toEqual([
      { x: 12, y: 34 },
      { x: 56, y: 78 },
    ])
    // Restored photos keep their stored keys, so nothing is written again.
    expect(saved.map((p) => p.id)).toEqual(['k1', 'k2'])
  })

  it('restoring 4K before the device check answers keeps 4K pending', async () => {
    let resolveProbe!: (ok: boolean) => void
    vi.mocked(canExportQuality).mockImplementation(() => new Promise((r) => (resolveProbe = r)))
    useSaved({
      entries: [
        { key: 'k1', file: jpeg('r1.jpg'), landing: { x: 1, y: 2 } },
        { key: 'k2', file: jpeg('r2.jpg'), landing: { x: 3, y: 4 } },
      ],
      settings: { ...DEFAULT_SETTINGS, format: 'horizontal', quality: '4k', durationScale: 1, textLeft: '', textRight: '' },
    })
    const { user } = await renderReady()
    await user.click(await screen.findByRole('button', { name: 'Restore your last 2 photos' }))
    await waitFor(() => expect(thumbs()).toHaveLength(2))
    expect(screen.getByRole('radio', { name: '4K' })).toBeChecked()
    await waitFor(() => expect(canExportQuality).toHaveBeenCalled(), { timeout: 4000 })
    await act(async () => resolveProbe(true))
    expect(screen.getByRole('radio', { name: '4K' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '4K' })).toBeEnabled()
  })

  it('Dismiss forgets the saved session', async () => {
    useSaved({
      entries: [{ key: 'k1', file: jpeg('r1.jpg'), landing: { x: 1, y: 2 } }],
      settings: { ...DEFAULT_SETTINGS, format: 'horizontal', quality: 'hd', durationScale: 1, textLeft: '', textRight: '' },
    })
    const { user } = await renderReady()
    await screen.findByRole('button', { name: 'Restore your last photo' })
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(clearSession).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Restore your last/ })).toBeNull()
    expect(loadPhotos).not.toHaveBeenCalled()
  })

  it('saves user photos on-device after changes and clears on Back to sample photos', async () => {
    const { user } = await renderReady()
    await user.upload(screen.getByTestId('upload-input'), [jpeg('a.jpg'), jpeg('b.jpg')])
    await waitFor(() => expect(saveSession).toHaveBeenCalled(), { timeout: 3000 })
    const [photosArg, settingsArg] = vi.mocked(saveSession).mock.calls.at(-1)!
    expect(photosArg.map((p) => p.file.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(settingsArg.format).toBe('horizontal')
    expect(clearSession).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Back to sample photos' }))
    await waitFor(() => expect(clearSession).toHaveBeenCalled())
  })

  it('never saves the sample photos', async () => {
    await renderReady()
    await new Promise((r) => setTimeout(r, 1200))
    expect(saveSession).not.toHaveBeenCalled()
    expect(clearSession).not.toHaveBeenCalled()
  })

  it('closing the share sheet (AbortError) shows no error', async () => {
    const share = vi.fn(async () => {
      throw new DOMException('Share canceled', 'AbortError')
    })
    const restore = onPhone()
    try {
      const { user, shareButton } = await exportOnPhone(share)
      await user.click(shareButton)
      expect(share).toHaveBeenCalledTimes(1)
      await act(async () => {})
      expect(screen.getByRole('status')).not.toHaveTextContent('Sharing is not available')
      // A real failure does say so.
      share.mockImplementationOnce(async () => {
        throw new Error('NotAllowedError')
      })
      await user.click(shareButton)
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sharing is not available. Use Download instead.'))
    } finally {
      restore()
      forgetShare()
    }
  })

  it('a second Save or share tap while sharing is ignored', async () => {
    let finish!: () => void
    const share = vi.fn(() => new Promise<void>((r) => (finish = r)))
    const restore = onPhone()
    try {
      const { user, shareButton } = await exportOnPhone(share)
      await user.click(shareButton)
      await user.click(shareButton)
      expect(share).toHaveBeenCalledTimes(1)
      await act(async () => finish())
      await user.click(shareButton)
      expect(share).toHaveBeenCalledTimes(2)
    } finally {
      restore()
      forgetShare()
    }
  })
})
