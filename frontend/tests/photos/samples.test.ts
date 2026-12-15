import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSamplePhotos, SAMPLE_COUNT } from '../../src/photos/samples'
import { defaultLanding } from '../../src/render/geometry'
import type { WorkerLike } from '../../src/workers/runWorker'

function fakeBitmap(i: number) {
  return { width: 1600, height: 1200, close: vi.fn(), i } as unknown as ImageBitmap
}

function workerReplying(data: unknown): WorkerLike & { posted: unknown[] } {
  const w = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    posted: [] as unknown[],
    terminate: vi.fn(),
    postMessage(msg: unknown) {
      w.posted.push(msg)
      queueMicrotask(() => w.onmessage?.({ data } as MessageEvent))
    },
  }
  return w
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createSamplePhotos', () => {
  it('uses the bitmaps painted by the worker, off the main thread', async () => {
    const bitmaps = Array.from({ length: SAMPLE_COUNT }, (_, i) => fakeBitmap(i))
    const worker = workerReplying(bitmaps)
    const photos = await createSamplePhotos(() => worker)
    expect(worker.posted).toHaveLength(1)
    expect(photos).toHaveLength(SAMPLE_COUNT)
    photos.forEach((p, i) => {
      expect(p.preview).toBe(bitmaps[i])
      expect(p).toMatchObject({ name: `Sample ${i + 1}`, file: null, width: 1600, height: 1200, sample: true })
      expect(p.landing).toEqual(defaultLanding(i))
    })
    expect(new Set(photos.map((p) => p.id)).size).toBe(SAMPLE_COUNT)
  })

  it('paints on the main thread when no worker can do it', async () => {
    const paints: number[] = []
    const ctx = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === 'createLinearGradient' || key === 'createRadialGradient'
            ? () => ({ addColorStop: () => undefined })
            : () => undefined,
        set: () => true,
      },
    )
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor() {
          paints.push(1)
        }
        getContext() {
          return ctx
        }
      },
    )
    vi.stubGlobal('createImageBitmap', vi.fn(async () => fakeBitmap(0)))
    const photos = await createSamplePhotos(() => null)
    expect(paints).toHaveLength(SAMPLE_COUNT)
    expect(photos).toHaveLength(SAMPLE_COUNT)
  })

  it('ignores a worker reply that is not a full set of bitmaps', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined)
    await expect(createSamplePhotos(() => workerReplying([fakeBitmap(0)]))).rejects.toThrow()
  })
})
