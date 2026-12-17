import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny'
import { FullResCache } from '../photos/load'
import { BITRATE, EXPORT_PRESETS, INSET_SCALE } from '../render/geometry'
import { renderFrame, type ImageSourceFn } from '../render/renderer'
import { frameAt, totalDurationMs } from '../render/timeline'
import type { Format, FrameState, Photo, Quality, Settings } from '../types'
import { runWorker, type WorkerLike } from '../workers/runWorker'

export type ExportResult = {
  blob: Blob
  mime: string
  ext: 'mp4' | 'webm'
  usedFallback: boolean
  /** The quality actually encoded (4K can drop to HD on this device). */
  quality: Quality
}

export type ExportOptions = {
  photos: Photo[]
  settings: Settings
  fontFamily: string
  onProgress: (p: number) => void
  signal: AbortSignal
}

const FPS = 30
/** Layers drawn larger than this fraction of the frame use the full-res bitmap. */
const FULL_RES_THRESHOLD = 0.25
const YIELD_EVERY_FRAMES = 10
const FALLBACK_BITRATE = 12_000_000
const FALLBACK_MIME_TYPES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm',
]
const FONT_SPEC = '48px "Instrument Serif"'

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type DrawSource = CanvasImageSource & { width: number; height: number }

function abortError(): DOMException {
  return new DOMException('Export cancelled', 'AbortError')
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError()
}

/**
 * Indices of the layers whose on-screen scale exceeds FULL_RES_THRESHOLD for
 * this frame, outer first. Mirrors the renderer's camera: during a transition
 * the outer layer is at k = (1/INSET_SCALE)^(1-progress) and each deeper layer
 * is INSET_SCALE times smaller.
 */
export function layersNeedingFullRes(state: FrameState, n: number): number[] {
  if (n <= 0) return []
  const top = Math.min(Math.max(0, Math.floor(state.index)), n - 1)
  let scale = 1
  if (top > 0 && state.progress < 1) {
    const nz = state.nudge?.[0] ?? 0
    scale = Math.max(1, (1 / INSET_SCALE) ** (1 - Math.max(0, state.progress)) * (1 + nz))
  }
  const out: number[] = []
  for (let i = top; i >= 0 && scale > FULL_RES_THRESHOLD; i--) {
    out.push(i)
    scale *= INSET_SCALE
  }
  return out
}

const PROBE_WORKER_TIMEOUT_MS = 10_000

function probeWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null
  return new Worker(new URL('./encodeProbe.worker.ts', import.meta.url), { type: 'module' })
}

/**
 * Whether this device can encode quality `q` in format `f`. Asked in a worker first, because the
 * browser's encoder check can block the page; checked here when no worker can answer.
 */
export async function canExportQuality(
  q: Quality,
  f: Format,
  createWorker: () => WorkerLike | null = probeWorker,
): Promise<boolean> {
  const { width, height } = EXPORT_PRESETS[q][f]
  const answer = await runWorker<boolean>(createWorker, { width, height, bitrate: BITRATE[q] }, PROBE_WORKER_TIMEOUT_MS)
  if (answer !== null) return answer
  try {
    return await canEncodeVideo('avc', { width, height, bitrate: BITRATE[q] })
  } catch {
    return false
  }
}

function frameCount(totalMs: number): number {
  // The epsilon keeps float noise (e.g. 78.0000001) from adding a frame.
  return Math.max(1, Math.ceil((totalMs * FPS) / 1000 - 1e-6))
}

async function loadFonts(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && document.fonts) await document.fonts.load(FONT_SPEC)
  } catch {
    // Rendering falls back to the next font in the stack.
  }
}

function createCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return c
}

function context2d(canvas: HTMLCanvasElement | OffscreenCanvas): Ctx2D {
  const ctx = canvas.getContext('2d', { alpha: false }) as Ctx2D | null
  if (!ctx) throw new Error('Canvas 2D context is not available')
  return ctx
}

const yieldToEventLoop = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

export async function exportVideo(o: ExportOptions): Promise<ExportResult> {
  throwIfAborted(o.signal)
  await loadFonts()
  const { format, quality } = o.settings
  if (await canExportQuality(quality, format)) return encodeMp4(o, quality)
  if (quality === '4k' && (await canExportQuality('hd', format))) return encodeMp4(o, 'hd')
  return recordFallback(o)
}

async function encodeMp4(o: ExportOptions, quality: Quality): Promise<ExportResult> {
  const { photos, settings, signal } = o
  const { width: W, height: H } = EXPORT_PRESETS[quality][settings.format]
  const n = photos.length
  const total = totalDurationMs(n, settings.durationScale)
  const frames = frameCount(total)
  const renderOpts = {
    textLeft: settings.textLeft,
    textRight: settings.textRight,
    fontFamily: o.fontFamily,
  }

  const canvas = createCanvas(W, H)
  const ctx = context2d(canvas)
  const cache = new FullResCache()
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    bitrate: BITRATE[quality],
    latencyMode: 'quality',
  })
  output.addVideoTrack(source, { frameRate: FPS })

  let finished = false
  try {
    await output.start()
    for (let f = 0; f < frames; f++) {
      throwIfAborted(signal)
      const state = frameAt((f * 1000) / FPS, n, settings.durationScale)
      const needed = layersNeedingFullRes(state, n)
      const bitmaps = await Promise.all(needed.map((i) => cache.get(photos[i], W, H)))
      throwIfAborted(signal)
      const full = new Map<number, DrawSource>()
      needed.forEach((i, k) => full.set(i, bitmaps[k]))
      const getImage: ImageSourceFn = (i) => full.get(i) ?? photos[i].preview
      // Synchronous draw right after the awaits, so no cached bitmap is
      // evicted (and closed) between fetch and use.
      renderFrame(ctx, W, H, photos, getImage, state, renderOpts)
      await source.add(f / FPS, 1 / FPS)
      o.onProgress(f / frames)
      if ((f + 1) % YIELD_EVERY_FRAMES === 0) await yieldToEventLoop()
    }
    throwIfAborted(signal)
    await output.finalize()
    finished = true
    const buffer = target.buffer
    if (!buffer) throw new Error('Encoder produced no output')
    o.onProgress(1)
    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      mime: 'video/mp4',
      ext: 'mp4',
      usedFallback: false,
      quality,
    }
  } catch (err) {
    if (!finished) await output.cancel().catch(() => undefined)
    if (signal.aborted) throw abortError()
    throw err
  } finally {
    cache.clear()
  }
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  return FALLBACK_MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
}

/**
 * Real-time capture for browsers without WebCodecs H.264. Always HD, drawn
 * from preview bitmaps (the full-res fetch cannot keep pace with rAF).
 */
async function recordFallback(o: ExportOptions): Promise<ExportResult> {
  const { photos, settings, signal } = o
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video export is not supported in this browser')
  }
  const { width: W, height: H } = EXPORT_PRESETS.hd[settings.format]
  const n = photos.length
  const total = totalDurationMs(n, settings.durationScale)
  const renderOpts = {
    textLeft: settings.textLeft,
    textRight: settings.textRight,
    fontFamily: o.fontFamily,
  }

  // captureStream exists only on HTMLCanvasElement, not on OffscreenCanvas.
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = context2d(canvas)
  const getImage: ImageSourceFn = (i) => photos[i].preview
  const draw = (tMs: number): void =>
    renderFrame(ctx, W, H, photos, getImage, frameAt(tMs, n, settings.durationScale), renderOpts)

  draw(0)
  const stream = canvas.captureStream(FPS)
  const mimeType = pickRecorderMime()
  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: FALLBACK_BITRATE,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  try {
    // A recorder error ends the export at once, not after the whole clip has played.
    let failure: Error | null = null
    let failLoop: ((e: Error) => void) | null = null
    const stopped = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve()
      recorder.onerror = () => {
        failure = new Error('Recording failed')
        reject(failure)
        failLoop?.(failure)
      }
    })
    stopped.catch(() => undefined)
    recorder.start()

    await new Promise<void>((resolve, reject) => {
      failLoop = reject
      const start = performance.now()
      let lastFrame = false
      const tick = (ts: number): void => {
        if (failure) {
          reject(failure)
          return
        }
        if (signal.aborted) {
          reject(abortError())
          return
        }
        if (lastFrame) {
          // One more frame after the final draw so the capture includes it.
          resolve()
          return
        }
        const elapsed = Math.min(total, Math.max(0, ts - start))
        draw(elapsed)
        o.onProgress(total > 0 ? Math.min(0.99, elapsed / total) : 0)
        if (elapsed >= total) lastFrame = true
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })

    recorder.stop()
    await stopped
    const mime = recorder.mimeType || mimeType || 'video/webm'
    o.onProgress(1)
    return {
      blob: new Blob(chunks, { type: mime }),
      mime,
      ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm',
      usedFallback: true,
      quality: 'hd',
    }
  } catch (err) {
    if (recorder.state !== 'inactive') recorder.stop()
    if (signal.aborted) throw abortError()
    throw err
  } finally {
    for (const t of stream.getTracks()) t.stop()
  }
}
