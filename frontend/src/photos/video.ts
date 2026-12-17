import { defaultLanding } from '../render/geometry'
import type { Clip, Photo } from '../types'
import { DecodeError, PREVIEW_MAX_EDGE } from './load'

const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp'])
const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.m4v', '.webm', '.3gp']
const SEEK_TIMEOUT_MS = 8000
/** Stay this far before the end: seeking to the exact duration can show no frame. */
const END_GUARD_MS = 50

export function isVideoFile(file: File): boolean {
  const type = file.type.toLowerCase()
  if (type.startsWith('video/')) return VIDEO_TYPES.has(type) || VIDEO_EXTENSIONS.some((e) => file.name.toLowerCase().endsWith(e))
  if (type) return false
  const name = file.name.toLowerCase()
  return VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext))
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** The media time (seconds) of a clip `msIntoClip` after it starts playing, kept inside the file. */
export function mediaSeconds(clip: Pick<Clip, 'durationMs'>, msIntoClip: number): number {
  return clamp(msIntoClip, 0, Math.max(0, clip.durationMs - END_GUARD_MS)) / 1000
}

function once(target: EventTarget, ok: string, fail = 'error', timeoutMs = SEEK_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error(`timeout waiting for ${ok}`)), timeoutMs)
    function finish(err?: Error) {
      clearTimeout(timer)
      target.removeEventListener(ok, onOk)
      target.removeEventListener(fail, onFail)
      if (err) reject(err)
      else resolve()
    }
    const onOk = () => finish()
    const onFail = () => finish(new Error(`video ${fail}`))
    target.addEventListener(ok, onOk)
    target.addEventListener(fail, onFail)
  })
}

export function createVideoElement(url: string): HTMLVideoElement {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.crossOrigin = 'anonymous'
  v.src = url
  return v
}

export async function waitForMetadata(v: HTMLVideoElement): Promise<void> {
  if (v.readyState >= 1) return
  await once(v, 'loadedmetadata')
}

/** Seeks and resolves once the new frame is ready to draw. */
export async function seekVideo(v: HTMLVideoElement, seconds: number): Promise<void> {
  await waitForMetadata(v)
  if (Math.abs(v.currentTime - seconds) < 0.001 && v.readyState >= 2) return
  const seeked = once(v, 'seeked')
  v.currentTime = seconds
  await seeked
  if (v.readyState < 2) await once(v, 'loadeddata')
}

async function grab(v: HTMLVideoElement, seconds: number, maxEdge: number): Promise<ImageBitmap> {
  await seekVideo(v, seconds)
  const w = v.videoWidth
  const h = v.videoHeight
  if (!w || !h) throw new DecodeError('Video has no picture')
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  return createImageBitmap(v, {
    resizeWidth: Math.max(1, Math.round(w * scale)),
    resizeHeight: Math.max(1, Math.round(h * scale)),
    resizeQuality: 'high',
  })
}

/** First and last frames of a clip, at preview size. */
export async function clipFrames(url: string, clip: Pick<Clip, 'durationMs' | 'clipMs'>): Promise<{ start: ImageBitmap; end: ImageBitmap }> {
  const v = createVideoElement(url)
  try {
    const start = await grab(v, mediaSeconds(clip, 0), PREVIEW_MAX_EDGE)
    try {
      const end = await grab(v, mediaSeconds(clip, clip.clipMs), PREVIEW_MAX_EDGE)
      return { start, end }
    } catch (err) {
      start.close()
      throw err
    }
  } finally {
    v.removeAttribute('src')
    v.load()
  }
}

/** Opens a video file as a pile-up item. Throws DecodeError if the browser cannot play it. */
export async function loadVideo(file: File, index: number): Promise<Photo> {
  const url = URL.createObjectURL(file)
  const v = createVideoElement(url)
  try {
    await waitForMetadata(v)
    const durationMs = Math.round(v.duration * 1000)
    if (!Number.isFinite(durationMs) || durationMs < 200 || !v.videoWidth) throw new DecodeError('Unreadable video')
    const width = v.videoWidth
    const height = v.videoHeight
    v.removeAttribute('src')
    v.load()
    const { start, end } = await clipFrames(url, { durationMs, clipMs: durationMs })
    return {
      id: crypto.randomUUID(),
      name: file.name,
      file,
      preview: start,
      width,
      height,
      landing: defaultLanding(index),
      sample: false,
      clip: { url, durationMs, clipMs: durationMs, endFrame: end },
    }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err instanceof DecodeError ? err : new DecodeError(err instanceof Error ? err.message : undefined)
  }
}

/** Frees what a video item holds outside the bitmap it shares with photos. */
export function releaseClip(clip: Clip | undefined): void {
  if (!clip) return
  clip.endFrame.close()
  URL.revokeObjectURL(clip.url)
}
