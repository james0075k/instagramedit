import { ALL_FORMATS, BlobSource, CanvasSink, Input, type WrappedCanvas } from 'mediabunny'
import { coverRect } from '../render/geometry'
import { createVideoElement, seekVideo } from '../photos/video'

export type Drawable = CanvasImageSource & { width: number; height: number }

/**
 * Frames of one clip at export size, read in increasing time order. The
 * export knows every timestamp it will ask for before it starts, so the reader
 * is given the whole sorted list up front.
 */
export interface ClipReader {
  /** The frame at `seconds`, which must be one of the listed timestamps, in order. */
  frame(seconds: number): Promise<Drawable | null>
  close(): Promise<void>
}

/**
 * WebCodecs decoding through mediabunny: each packet is decoded at most once
 * for a sorted list of timestamps, frames come out already cover-cropped to the
 * export size, and nothing waits for real-time playback.
 */
async function mediabunnyReader(file: File, timestamps: readonly number[], W: number, H: number): Promise<ClipReader | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) {
      input.dispose()
      return null
    }
    const sink = new CanvasSink(track, { width: W, height: H, fit: 'cover', poolSize: 2 })
    const iterator = sink.canvasesAtTimestamps(timestamps)
    let index = -1
    let current: WrappedCanvas | null = null
    return {
      async frame(seconds) {
        // Advance to the requested timestamp; earlier ones were already consumed.
        while (index < timestamps.length - 1 && (index < 0 || timestamps[index] < seconds)) {
          const step = await iterator.next()
          if (step.done) break
          index++
          if (step.value) current = step.value
        }
        return current ? (current.canvas as Drawable) : null
      },
      async close() {
        await iterator.return(undefined).catch(() => undefined)
        input.dispose()
      },
    }
  } catch {
    input.dispose()
    return null
  }
}

/** Fallback for files WebCodecs cannot decode: seek a <video> per frame and draw it cover-cropped. */
function elementReader(file: File, W: number, H: number): ClipReader {
  const url = URL.createObjectURL(file)
  const video = createVideoElement(url)
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  let last = -1
  return {
    async frame(seconds) {
      if (!ctx) return null
      if (seconds !== last) {
        await seekVideo(video, seconds)
        const c = coverRect(video.videoWidth, video.videoHeight, W, H)
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(video, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H)
        last = seconds
      }
      return canvas as Drawable
    },
    async close() {
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    },
  }
}

export async function openClipReader(file: File, timestamps: readonly number[], W: number, H: number): Promise<ClipReader> {
  return (await mediabunnyReader(file, timestamps, W, H)) ?? elementReader(file, W, H)
}
