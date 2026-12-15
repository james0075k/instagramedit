import type { Photo } from '../types'
import { whenIdle } from './idle'
import { defaultLanding } from '../render/geometry'
import { runWorker, type WorkerLike } from '../workers/runWorker'
import { paintSample, SAMPLE_COUNT, SAMPLE_H, SAMPLE_W } from './samplePaint'

export { SAMPLE_COUNT }

const WORKER_TIMEOUT_MS = 10_000

function defaultWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null
  return new Worker(new URL('./samples.worker.ts', import.meta.url), { type: 'module' })
}

function toPhoto(preview: ImageBitmap, i: number): Photo {
  return {
    id: crypto.randomUUID(),
    name: `Sample ${i + 1}`,
    file: null,
    preview,
    width: SAMPLE_W,
    height: SAMPLE_H,
    landing: defaultLanding(i),
    sample: true,
  }
}

/** Paints the samples on this thread, one per idle slice (each one is a long task on a slow phone). */
async function paintHere(): Promise<ImageBitmap[]> {
  const bitmaps: ImageBitmap[] = []
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    await whenIdle()
    const canvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not available in this browser')
    paintSample(ctx, i)
    bitmaps.push(await createImageBitmap(canvas))
  }
  return bitmaps
}

/**
 * The sample photos shown on a fresh visit. They are painted in a worker, so the page stays responsive
 * while it loads; where a worker cannot paint, the page paints them itself.
 */
export async function createSamplePhotos(createWorker: () => WorkerLike | null = defaultWorker): Promise<Photo[]> {
  const fromWorker = await runWorker<ImageBitmap[]>(createWorker, 'paint', WORKER_TIMEOUT_MS)
  if (fromWorker && fromWorker.length === SAMPLE_COUNT) return fromWorker.map(toPhoto)
  fromWorker?.forEach((b) => b.close())
  return (await paintHere()).map(toPhoto)
}
