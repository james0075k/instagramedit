// Paints the sample artworks off the main thread and sends them back as transferable bitmaps.
// Replies null when this browser cannot paint in a worker, so the page paints them itself.
import { paintSample, SAMPLE_COUNT, SAMPLE_H, SAMPLE_W } from './samplePaint'

self.onmessage = () => {
  try {
    const bitmaps: ImageBitmap[] = []
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const canvas = new OffscreenCanvas(SAMPLE_W, SAMPLE_H)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('No 2d context in this worker')
      paintSample(ctx, i)
      bitmaps.push(canvas.transferToImageBitmap())
    }
    self.postMessage(bitmaps, { transfer: bitmaps })
  } catch {
    self.postMessage(null)
  }
}
