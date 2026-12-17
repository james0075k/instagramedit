import type { Photo } from '../types'
import { defaultLanding } from '../render/geometry'
import type { Rejection } from './validate'
import { isVideoFile, loadVideo } from './video'

export const PREVIEW_MAX_EDGE = 1280

export class DecodeError extends Error {
  constructor(message = 'Could not decode image') {
    super(message)
    this.name = 'DecodeError'
  }
}

/**
 * Decodes the file once, honouring EXIF orientation, then resizes from that
 * decoded bitmap (no second decode of the file) when it is larger than the
 * preview edge.
 */
export async function loadPreview(
  file: File,
): Promise<{ preview: ImageBitmap; width: number; height: number }> {
  let full: ImageBitmap | undefined
  try {
    full = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const { width, height } = full
    const scale = Math.min(1, PREVIEW_MAX_EDGE / Math.max(width, height))
    if (scale === 1) return { preview: full, width, height }
    const preview = await createImageBitmap(full, {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: 'high',
    })
    full.close()
    return { preview, width, height }
  } catch (err) {
    full?.close()
    throw new DecodeError(err instanceof Error ? err.message : undefined)
  }
}

export type ImportProgress = (done: number, total: number) => void

export async function loadPhotos(
  files: File[],
  startIndex: number,
  onProgress?: ImportProgress,
): Promise<{ photos: Photo[]; rejected: Rejection[] }> {
  const photos: Photo[] = []
  const rejected: Rejection[] = []
  const total = files.length
  onProgress?.(0, total)
  for (const [i, file] of files.entries()) {
    try {
      if (isVideoFile(file)) {
        photos.push(await loadVideo(file, startIndex + photos.length))
        onProgress?.(i + 1, total)
        continue
      }
      const { preview, width, height } = await loadPreview(file)
      photos.push({
        id: crypto.randomUUID(),
        name: file.name,
        file,
        preview,
        width,
        height,
        landing: defaultLanding(startIndex + photos.length),
        sample: false,
      })
    } catch {
      rejected.push({ name: file.name, reason: 'decode' })
    }
    onProgress?.(i + 1, total)
  }
  return { photos, rejected }
}

export class FullResCache {
  private readonly entries = new Map<string, Promise<ImageBitmap>>()

  private readonly capacity: number

  constructor(capacity = 3) {
    this.capacity = capacity
  }

  get(photo: Photo, targetW: number, targetH: number): Promise<ImageBitmap> {
    if (photo.sample || !photo.file) return Promise.resolve(photo.preview)
    const key = `${photo.id}:${targetW}x${targetH}`
    const hit = this.entries.get(key)
    if (hit) {
      this.entries.delete(key)
      this.entries.set(key, hit)
      return hit
    }
    const scale = Math.min(1, Math.max(targetW / photo.width, targetH / photo.height))
    const pending = createImageBitmap(photo.file, {
      imageOrientation: 'from-image',
      resizeWidth: Math.max(1, Math.round(photo.width * scale)),
      resizeHeight: Math.max(1, Math.round(photo.height * scale)),
      resizeQuality: 'high',
    })
    pending.catch(() => {
      if (this.entries.get(key) === pending) this.entries.delete(key)
    })
    this.entries.set(key, pending)
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value as string
      const evicted = this.entries.get(oldest)
      this.entries.delete(oldest)
      void evicted?.then((b) => b.close()).catch(() => undefined)
    }
    return pending
  }

  clear(): void {
    for (const p of this.entries.values()) void p.then((b) => b.close()).catch(() => undefined)
    this.entries.clear()
  }
}
