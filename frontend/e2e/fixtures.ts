import { deflateSync } from 'node:zlib'
import { test as base, expect, type Page } from '@playwright/test'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** Minimal RGB PNG: solid color plus a diagonal stripe so different photos render different frames. */
export function makePng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const stride = width * 3 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const row = y * stride
    raw[row] = 0
    for (let x = 0; x < width; x++) {
      const stripe = Math.abs(x - y) < Math.max(2, Math.round(width / 10))
      const o = row + 1 + x * 3
      raw[o] = stripe ? 255 - rgb[0] : rgb[0]
      raw[o + 1] = stripe ? 255 - rgb[1] : rgb[1]
      raw[o + 2] = stripe ? 255 - rgb[2] : rgb[2]
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export interface UploadFile {
  name: string
  mimeType: string
  buffer: Buffer
}

export function pngFiles(count: number, size = 120, prefix = 'photo'): UploadFile[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `${prefix}-${i + 1}.png`,
    mimeType: 'image/png',
    buffer: makePng(size, Math.round(size * 0.75), [(i * 53) % 256, (i * 97 + 40) % 256, (i * 29 + 120) % 256]),
  }))
}

/** APP1 segment holding a single EXIF tag: Orientation (0x0112) = `orientation`. */
function exifOrientationSegment(orientation: number): Buffer {
  const tiff = Buffer.alloc(26)
  tiff.write('MM', 0, 'latin1') // big-endian
  tiff.writeUInt16BE(42, 2)
  tiff.writeUInt32BE(8, 4) // IFD0 offset
  tiff.writeUInt16BE(1, 8) // one entry
  tiff.writeUInt16BE(0x0112, 10) // Orientation
  tiff.writeUInt16BE(3, 12) // SHORT
  tiff.writeUInt32BE(1, 14) // count
  tiff.writeUInt16BE(orientation, 18)
  tiff.writeUInt32BE(0, 22) // no next IFD
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const head = Buffer.alloc(4)
  head.writeUInt16BE(0xffe1, 0)
  head.writeUInt16BE(payload.length + 2, 2)
  return Buffer.concat([head, payload])
}

/** Inserts an EXIF Orientation tag into a JPEG, after SOI and any JFIF APP0 segment. */
export function withExifOrientation(jpeg: Buffer, orientation: number): Buffer {
  if (jpeg.readUInt16BE(0) !== 0xffd8) throw new Error('not a JPEG')
  let at = 2
  if (jpeg.readUInt16BE(2) === 0xffe0) at = 4 + jpeg.readUInt16BE(4)
  return Buffer.concat([jpeg.subarray(0, at), exifOrientationSegment(orientation), jpeg.subarray(at)])
}

/**
 * A stored-landscape JPEG (width x height) that is green with a red top-left
 * quadrant, encoded by the browser, then tagged EXIF Orientation 6 (rotate 90
 * degrees clockwise). Displayed correctly it is portrait with red top-right.
 */
export async function exifRotatedJpeg(page: Page, width = 2000, height = 1500): Promise<UploadFile> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')!
      ctx.fillStyle = 'rgb(0, 200, 0)'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgb(220, 0, 0)'
      ctx.fillRect(0, 0, w / 2, h / 2)
      return c.toDataURL('image/jpeg', 0.92).split(',')[1]
    },
    [width, height] as const,
  )
  return { name: 'rotated.jpg', mimeType: 'image/jpeg', buffer: withExifOrientation(Buffer.from(base64, 'base64'), 6) }
}

export type Rgb = [number, number, number]

/** Reads pixels of the live preview canvas at fractional positions. */
export async function previewPixels(page: Page, points: [number, number][]): Promise<Rgb[]> {
  const canvas = page.getByRole('region', { name: 'Preview' }).locator('canvas')
  return canvas.evaluate((el: HTMLCanvasElement, pts) => {
    const ctx = el.getContext('2d')!
    return pts.map(([fx, fy]) => {
      const d = ctx.getImageData(Math.floor(el.width * fx), Math.floor(el.height * fy), 1, 1).data
      return [d[0], d[1], d[2]] as [number, number, number]
    })
  }, points)
}

export const isRed = ([r, g, b]: Rgb) => r > 150 && g < 90 && b < 90
export const isGreen = ([r, g, b]: Rgb) => g > 130 && r < 90 && b < 90

export async function upload(page: Page, files: UploadFile[]): Promise<void> {
  await page.getByTestId('upload-input').setInputFiles(files)
}

/** The /api/* routes do not exist under `vite preview`; the browser logs those 404s itself. */
const API_404 = /Failed to load resource: the server responded with a status of 404/

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return
      // Only the browser's own network-failure line for /api is tolerated; any other console.error fails the test.
      const url = msg.location().url
      if (API_404.test(msg.text()) && url.includes('/api/')) return
      errors.push(msg.text())
    })
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
    await use(errors)
  },
})

export { expect }
