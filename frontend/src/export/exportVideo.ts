import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny'
import { FullResCache } from '../photos/load'
import { fontById, loadCaptionFont } from '../render/captionFont'
import { captionOptions } from '../render/captionOptions'
import { BITRATE, EXPORT_PRESETS } from '../render/geometry'
import { renderFrame, type ImageSourceFn } from '../render/renderer'
import { clipTimeAt, frameAt, itemHolds, totalDurationMs } from '../render/timeline'
import { layerScales, liveClipsAt } from '../render/layers'
import { ClipPlayers } from '../render/clipPlayers'
import { mediaSeconds } from '../photos/video'
import { openClipReader, type ClipReader } from './clipReader'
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
  return layerScales(state, n, FULL_RES_THRESHOLD).map((l) => l.index)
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
  await loadCaptionFont(fontById(o.settings.fontId))
  const { format, quality } = o.settings
  if (await canExportQuality(quality, format)) return encodeMp4(o, quality)
  if (quality === '4k' && (await canExportQuality('hd', format))) return encodeMp4(o, 'hd')
  return recordFallback(o)
}

async function encodeMp4(o: ExportOptions, quality: Quality): Promise<ExportResult> {
  const { photos, settings, signal } = o
  const { width: W, height: H } = EXPORT_PRESETS[quality][settings.format]
  const n = photos.length
  const scale = settings.durationScale
  const holds = itemHolds(photos, scale)
  const total = totalDurationMs(holds, scale)
  const frames = frameCount(total)
  const renderOpts = captionOptions(settings)
  const plan = planClipFrames(photos, holds, scale, frames)
  // One decoder per forward pass of a clip (a pass ends each time the clip loops).
  const readers = new Map<string, ClipReader>()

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
      const tMs = (f * 1000) / FPS
      const state = frameAt(tMs, holds, scale)
      const clipTimes = plan.frames[f]
      // Photos big enough for full resolution, plus every clip that plays in this frame.
      const needed = [...new Set([...layersNeedingFullRes(state, n).filter((i) => !photos[i].clip), ...(clipTimes?.keys() ?? [])])]
      const sources = await Promise.all(
        needed.map(async (i): Promise<DrawSource | null> => {
          const use = clipTimes?.get(i)
          if (!use) return photos[i].clip ? null : cache.get(photos[i], W, H)
          let reader = readers.get(use.pass)
          if (!reader) {
            reader = await openClipReader(photos[i].file!, plan.timestamps.get(use.pass) ?? [use.seconds], W, H)
            readers.set(use.pass, reader)
          }
          return reader.frame(use.seconds)
        }),
      )
      throwIfAborted(signal)
      const full = new Map<number, DrawSource>()
      needed.forEach((i, k) => {
        const src = sources[k]
        if (src) full.set(i, src)
      })
      const getImage: ImageSourceFn = (i) => full.get(i) ?? stillFrame(photos[i], tMs, i, holds, scale)
      // Synchronous draw right after the awaits, so no cached bitmap is
      // evicted (and closed) between fetch and use.
      renderFrame(ctx, W, H, photos, getImage, state, renderOpts)
      // A clip whose last needed frame is drawn frees its decoder.
      for (const pass of plan.lastUse.get(f) ?? []) {
        void readers.get(pass)?.close()
        readers.delete(pass)
      }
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
    for (const reader of readers.values()) void reader.close()
  }
}

/** Preview-size still of an item: a photo's preview, or a clip's first or last trimmed frame. */
function stillFrame(photo: Photo, tMs: number, i: number, holds: readonly number[], scale: number): DrawSource {
  if (!photo.clip) return photo.preview
  return clipTimeAt(tMs, i, holds, scale) >= photo.clip.clipMs ? photo.clip.endFrame : photo.preview
}

type ClipPlan = {
  /** Per frame: each playing clip's media time (s) and the decoder pass that reads it. */
  frames: (Map<number, { seconds: number; pass: string }> | undefined)[]
  /** Per pass ("clip:loop"): every timestamp it is asked for, increasing, no repeats. */
  timestamps: Map<string, number[]>
  /** Frame index -> passes that are not needed after it. */
  lastUse: Map<number, string[]>
}

/**
 * Every clip frame the export draws as video, decided before encoding starts:
 * a clip plays full-screen and keeps looping once shrunk, while it is drawn at
 * least LIVE_CLIP_SCALE wide. Its timestamps only rise within one loop, so each
 * loop is one forward pass with its own decoder, opened when it starts and
 * closed after its last frame: never more decoders than clips on screen.
 */
export function planClipFrames(photos: Photo[], holds: readonly number[], scale: number, frames: number): ClipPlan {
  const plan: ClipPlan = { frames: new Array(frames), timestamps: new Map(), lastUse: new Map() }
  if (!photos.some((p) => p.clip && p.file)) return plan
  const last = new Map<string, number>()
  const current = new Map<number, { pass: string; loop: number; prev: number }>()
  for (let f = 0; f < frames; f++) {
    const tMs = (f * 1000) / FPS
    const { live } = liveClipsAt(tMs, photos, holds, scale, frameAt(tMs, holds, scale))
    for (const { item, index: i, ms } of live) {
      if (!item.clip || !item.file) continue
      const seconds = mediaSeconds(item.clip, ms)
      let cur = current.get(i)
      // A new pass each time the clip wraps back towards its start.
      if (!cur || seconds < cur.prev) {
        const loop = cur ? cur.loop + 1 : 0
        cur = { pass: `${i}:${loop}`, loop, prev: seconds }
        current.set(i, cur)
      }
      cur.prev = seconds
      ;(plan.frames[f] ??= new Map()).set(i, { seconds, pass: cur.pass })
      const list = plan.timestamps.get(cur.pass) ?? []
      if (list[list.length - 1] !== seconds) list.push(seconds)
      plan.timestamps.set(cur.pass, list)
      last.set(cur.pass, f)
    }
  }
  for (const [pass, f] of last) plan.lastUse.set(f, [...(plan.lastUse.get(f) ?? []), pass])
  return plan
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
  const scale = settings.durationScale
  const holds = itemHolds(photos, scale)
  const total = totalDurationMs(holds, scale)
  const renderOpts = captionOptions(settings)
  // Real-time capture: the clip on screen plays in a hidden player, as in the preview.
  const players = new ClipPlayers(() => undefined)
  const hasClips = photos.some((p) => p.clip)

  // captureStream exists only on HTMLCanvasElement, not on OffscreenCanvas.
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = context2d(canvas)
  const draw = (tMs: number): void => {
    const state = frameAt(tMs, holds, scale)
    const { live, next } = hasClips ? liveClipsAt(tMs, photos, holds, scale, state) : { live: [], next: null }
    const els = hasClips
      ? players.sync(
          live.flatMap((l) => (l.item.clip ? [{ id: l.item.id, url: l.item.clip.url, seconds: mediaSeconds(l.item.clip, l.ms) }] : [])),
          next?.clip ? { id: next.id, url: next.clip.url } : null,
          true,
        )
      : new Map<string, HTMLVideoElement>()
    const getImage: ImageSourceFn = (i) => els.get(photos[i].id) ?? stillFrame(photos[i], tMs, i, holds, scale)
    renderFrame(ctx, W, H, photos, getImage, state, renderOpts)
  }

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
    players.dispose()
    for (const t of stream.getTracks()) t.stop()
  }
}
