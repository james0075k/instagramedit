import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import { canExportQuality, exportVideo, layersNeedingFullRes } from '../../src/export/exportVideo'
import { FullResCache } from '../../src/photos/load'
import { BITRATE, EXPORT_PRESETS, INSET_SCALE } from '../../src/render/geometry'
import type { Photo, Settings } from '../../src/types'
import { RecordingContext } from '../helpers/recordingContext'

const mb = vi.hoisted(() => {
  const state = {
    canEncode: (_w: number, _h: number): boolean => true,
    canEncodeCalls: [] as { codec: string; width?: number; height?: number; bitrate?: unknown }[],
    adds: [] as [number, number | undefined][],
    sources: [] as { canvas: { width: number; height: number }; config: Record<string, unknown> }[],
    outputs: [] as { cancel: ReturnType<typeof vi.fn>; finalize: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn>; format: unknown }[],
    onAdd: (_t: number): void => undefined,
  }
  return state
})

vi.mock('mediabunny', () => {
  class BufferTarget {
    buffer: ArrayBuffer | null = null
  }
  class Mp4OutputFormat {
    options: unknown
    constructor(options: unknown) {
      this.options = options
    }
  }
  class CanvasSource {
    constructor(canvas: { width: number; height: number }, config: Record<string, unknown>) {
      mb.sources.push({ canvas, config })
    }
    async add(t: number, d?: number): Promise<void> {
      mb.adds.push([t, d])
      mb.onAdd(t)
    }
  }
  class Output {
    target: BufferTarget
    format: unknown
    start = vi.fn(async () => undefined)
    cancel = vi.fn(async () => undefined)
    finalize = vi.fn(async () => {
      this.target.buffer = new ArrayBuffer(8)
    })
    addVideoTrack = vi.fn()
    constructor(o: { target: BufferTarget; format: unknown }) {
      this.target = o.target
      this.format = o.format
      mb.outputs.push(this)
    }
  }
  return {
    BufferTarget,
    Mp4OutputFormat,
    CanvasSource,
    Output,
    canEncodeVideo: vi.fn(async (codec: string, o: { width: number; height: number; bitrate?: unknown }) => {
      mb.canEncodeCalls.push({ codec, ...o })
      return mb.canEncode(o.width, o.height)
    }),
  }
})

class FakeOffscreenCanvas {
  ctx = new RecordingContext()
  width: number
  height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }
  getContext(): RecordingContext {
    return this.ctx
  }
}

const bmp = (w: number, h: number, tag: string) =>
  ({ width: w, height: h, tag, close: vi.fn() }) as unknown as ImageBitmap

const photo = (id: string, withFile = false): Photo => ({
  id,
  name: `${id}.jpg`,
  file: withFile ? new File(['x'], `${id}.jpg`, { type: 'image/jpeg' }) : null,
  preview: bmp(1280, 960, `preview-${id}`),
  width: 4000,
  height: 3000,
  landing: { x: 80, y: 80 },
  sample: !withFile,
})

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...patch })

const run = (photos: Photo[], s: Settings, signal = new AbortController().signal, onProgress = vi.fn()) =>
  exportVideo({ photos, settings: s, onProgress, signal })

beforeEach(() => {
  mb.canEncode = () => true
  mb.canEncodeCalls.length = 0
  mb.adds.length = 0
  mb.sources.length = 0
  mb.outputs.length = 0
  mb.onAdd = () => undefined
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas)
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: vi.fn(async () => []) },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('layersNeedingFullRes', () => {
  it('settled frame needs only the top photo', () => {
    expect(layersNeedingFullRes({ index: 3, progress: 1 }, 5)).toEqual([3])
    expect(layersNeedingFullRes({ index: 0, progress: 1 }, 5)).toEqual([0])
  })
  it('early in a transition the previous photo is large on screen too', () => {
    // progress 0: camera k = 1/INSET_SCALE, previous layer fills the frame
    expect(layersNeedingFullRes({ index: 2, progress: 0 }, 5)).toEqual([2, 1])
  })
  it('late in a transition the previous photo is small again', () => {
    // previous layer scale = k * INSET_SCALE; at progress 0.95 it is under 0.25
    const k = (1 / INSET_SCALE) ** 0.05
    expect(k * INSET_SCALE).toBeLessThan(0.25)
    expect(layersNeedingFullRes({ index: 2, progress: 0.95 }, 5)).toEqual([2])
  })
  it('clamps the index to the photo count', () => {
    expect(layersNeedingFullRes({ index: 9, progress: 1 }, 3)).toEqual([2])
    expect(layersNeedingFullRes({ index: 0, progress: 1 }, 0)).toEqual([])
  })
})

describe('exportVideo (WebCodecs path)', () => {
  it('adds ceil(1575/1000*30) = 48 frames for 2 photos and reaches progress 1', async () => {
    const onProgress = vi.fn()
    const res = await run([photo('a'), photo('b')], settings(), new AbortController().signal, onProgress)
    expect(mb.adds).toHaveLength(48)
    expect(mb.adds[0]).toEqual([0, 1 / 30])
    expect(mb.adds[47][0]).toBeCloseTo(47 / 30)
    expect(onProgress).toHaveBeenLastCalledWith(1)
    expect(res.mime).toBe('video/mp4')
    expect(res.ext).toBe('mp4')
    expect(res.usedFallback).toBe(false)
    expect(res.blob.type).toBe('video/mp4')
    expect(res.blob.size).toBe(8)
    expect(mb.outputs[0].start).toHaveBeenCalled()
    expect(mb.outputs[0].finalize).toHaveBeenCalled()
    expect(mb.outputs[0].format).toMatchObject({ options: { fastStart: 'in-memory' } })
    expect(mb.sources[0].config).toMatchObject({ codec: 'avc', bitrate: 12_000_000 })
    expect(mb.sources[0].canvas).toMatchObject({ width: 1600, height: 1200 })
    expect(document.fonts.load).toHaveBeenCalledWith('400 48px "Instrument Serif", "Iowan Old Style", Georgia, serif')
  })

  it('uses the 4k preset and bitrate when 4k is encodable', async () => {
    await run([photo('a'), photo('b')], settings({ format: 'vertical', quality: '4k' }))
    expect(mb.sources[0].canvas).toMatchObject({ width: 2160, height: 2880 })
    expect(mb.sources[0].config).toMatchObject({ bitrate: 35_000_000 })
  })

  it('reports the quality actually used', async () => {
    expect((await run([photo('a'), photo('b')], settings({ quality: '4k' }))).quality).toBe('4k')
    expect((await run([photo('a'), photo('b')], settings({ quality: 'hd' }))).quality).toBe('hd')
    mb.canEncode = (w) => w < 2000
    expect((await run([photo('a'), photo('b')], settings({ quality: '4k' }))).quality).toBe('hd')
  })

  it('drops to the hd preset when 4k cannot be encoded but hd can', async () => {
    mb.canEncode = (w) => w < 2000
    const res = await run([photo('a'), photo('b')], settings({ quality: '4k' }))
    expect(res.usedFallback).toBe(false)
    expect(mb.sources[0].canvas).toMatchObject({ width: 1600, height: 1200 })
    expect(mb.sources[0].config).toMatchObject({ bitrate: 12_000_000 })
  })

  it('draws full-res bitmaps for large layers and previews for small ones', async () => {
    const full = bmp(2000, 1500, 'full')
    vi.stubGlobal('createImageBitmap', vi.fn(async () => full))
    const canvases: FakeOffscreenCanvas[] = []
    vi.stubGlobal(
      'OffscreenCanvas',
      class extends FakeOffscreenCanvas {
        constructor(w: number, h: number) {
          super(w, h)
          canvases.push(this)
        }
      },
    )
    await run([photo('a', true), photo('b', true)], settings())
    const draws = canvases[0].ctx.draws()
    const tags = new Set(draws.map((d) => d.image.tag))
    expect(tags.has('full')).toBe(true)
    // The tiny inset of photo a under settled photo b uses the preview.
    expect(tags.has('preview-a')).toBe(true)
  })

  it('aborting mid-way rejects with AbortError, cancels the output and clears the cache', async () => {
    const clear = vi.spyOn(FullResCache.prototype, 'clear')
    const ac = new AbortController()
    mb.onAdd = (t) => {
      if (t >= 20 / 30) ac.abort()
    }
    const p = run([photo('a'), photo('b')], settings(), ac.signal)
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(mb.outputs[0].cancel).toHaveBeenCalled()
    expect(mb.outputs[0].finalize).not.toHaveBeenCalled()
    expect(mb.adds.length).toBeLessThan(78)
    expect(clear).toHaveBeenCalled()
  })
})

describe('exportVideo (MediaRecorder fallback)', () => {
  it('uses the recorder and derives webm ext from its actual mimeType', async () => {
    mb.canEncode = () => false
    const ctx = new RecordingContext()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    )
    const stopTrack = vi.fn()
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
      configurable: true,
      value: vi.fn(() => ({ getTracks: () => [{ stop: stopTrack }] })),
    })
    const created: { mimeType: string; options: unknown; canvasSize: unknown }[] = []
    class FakeRecorder {
      static isTypeSupported = (t: string) => t.startsWith('video/webm')
      mimeType = 'video/webm;codecs=vp9'
      state = 'inactive'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(_stream: unknown, options: { mimeType: string }) {
        created.push({ mimeType: options.mimeType, options, canvasSize: null })
      }
      start(): void {
        this.state = 'recording'
      }
      stop(): void {
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob(['abc'], { type: this.mimeType }) })
        this.onstop?.()
      }
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      now += 500
      return setTimeout(() => cb(now), 0) as unknown as number
    })
    const onProgress = vi.fn()
    const res = await run([photo('a'), photo('b')], settings({ quality: '4k' }), new AbortController().signal, onProgress)
    expect(res.usedFallback).toBe(true)
    expect(res.quality).toBe('hd')
    expect(res.ext).toBe('webm')
    expect(res.mime).toBe('video/webm;codecs=vp9')
    expect(res.blob.size).toBe(3)
    expect(created[0].mimeType).toBe('video/webm;codecs=vp9')
    expect(created[0].options).toMatchObject({ videoBitsPerSecond: 12_000_000 })
    expect(onProgress).toHaveBeenLastCalledWith(1)
    expect(stopTrack).toHaveBeenCalled()
    expect(ctx.draws().length).toBeGreaterThan(0)
  })

  it('a recorder error rejects at once instead of waiting for the whole clip', async () => {
    mb.canEncode = () => false
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      new RecordingContext() as unknown as CanvasRenderingContext2D,
    )
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
      configurable: true,
      value: vi.fn(() => ({ getTracks: () => [{ stop: vi.fn() }] })),
    })
    class FailingRecorder {
      static isTypeSupported = () => true
      mimeType = 'video/webm'
      state = 'inactive'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      onerror: (() => void) | null = null
      start(): void {
        this.state = 'recording'
        setTimeout(() => this.onerror?.(), 0)
      }
      stop(): void {
        this.state = 'inactive'
        this.onstop?.()
      }
    }
    vi.stubGlobal('MediaRecorder', FailingRecorder)
    let now = 0
    let frames = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames++
      now += 5
      return setTimeout(() => cb(now), 0) as unknown as number
    })
    await expect(run([photo('a'), photo('b')], settings())).rejects.toThrow('Recording failed')
    // 2.6 s at 5 ms per frame would be 520 frames.
    expect(frames).toBeLessThan(20)
  })
})

describe('canExportQuality', () => {
  function worker(reply: unknown) {
    const w = {
      onmessage: null as ((e: MessageEvent) => void) | null,
      onerror: null as ((e: ErrorEvent) => void) | null,
      posted: [] as unknown[],
      terminate: vi.fn(),
      postMessage(msg: unknown) {
        w.posted.push(msg)
        queueMicrotask(() => w.onmessage?.({ data: reply } as MessageEvent))
      },
    }
    return w
  }

  it('asks a worker, so the encoder check does not block the page', async () => {
    mb.canEncode = () => true
    const w = worker(false)
    await expect(canExportQuality('4k', 'vertical', () => w)).resolves.toBe(false)
    const { width, height } = EXPORT_PRESETS['4k'].vertical
    expect(w.posted).toEqual([{ width, height, bitrate: BITRATE['4k'] }])
    expect(mb.canEncodeCalls).toHaveLength(0)
  })

  it('checks on the page when no worker can answer', async () => {
    mb.canEncode = (w) => w < 2000
    await expect(canExportQuality('4k', 'horizontal', () => worker(null))).resolves.toBe(false)
    await expect(canExportQuality('hd', 'horizontal', () => null)).resolves.toBe(true)
    expect(mb.canEncodeCalls).toHaveLength(2)
  })
})

describe('planClipFrames', () => {
  it('plays the clip whole in one pass, then keeps it looping in a new pass once shrunk', async () => {
    const { planClipFrames } = await import('../../src/export/exportVideo')
    const { holdsFor, totalDurationMs } = await import('../../src/render/timeline')
    const clipPhoto: Photo = {
      ...photo('v', true),
      clip: { url: 'blob:v', durationMs: 2000, clipMs: 2000, endFrame: bmp(1280, 960, 'end') },
    }
    const photos = [photo('a', true), clipPhoto, photo('b', true)]
    const holds = holdsFor([{}, { clipMs: 2000 }, {}], 1)
    const frames = Math.ceil((totalDurationMs(holds, 1) * 30) / 1000)
    const plan = planClipFrames(photos, holds, 1, frames)
    const first = plan.timestamps.get('1:0')!
    expect(first[0]).toBeLessThan(1 / 30)
    for (let k = 1; k < first.length; k++) expect(first[k]).toBeGreaterThan(first[k - 1])
    // The last frame stays just inside the file; about one frame per 1/30 s of the whole 2 s clip.
    expect(first[first.length - 1]).toBeCloseTo(1.95, 6)
    expect(first.length).toBeGreaterThanOrEqual(58)
    expect(first.length).toBeLessThanOrEqual(63)
    // Shrunk into photo b it starts again from the beginning, in a second pass.
    const second = plan.timestamps.get('1:1')!
    expect(second[0]).toBeLessThan(0.05)
    for (let k = 1; k < second.length; k++) expect(second[k]).toBeGreaterThan(second[k - 1])
    expect([...plan.timestamps.keys()].every((k) => k.startsWith('1:'))).toBe(true)
    // The first pass is freed before the second one starts.
    const endFirst = [...plan.lastUse.entries()].find(([, ps]) => ps.includes('1:0'))![0]
    const startSecond = plan.frames.findIndex((m) => m?.get(1)?.pass === '1:1')
    expect(endFirst).toBeLessThan(startSecond)
  })

  it('plans nothing for photo-only videos', async () => {
    const { planClipFrames } = await import('../../src/export/exportVideo')
    const plan = planClipFrames([photo('a', true), photo('b', true)], [180, 180], 1, 50)
    expect(plan.timestamps.size).toBe(0)
  })
})
