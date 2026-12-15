import type { Photo } from '../types'
import { whenIdle } from './idle'
import { defaultLanding } from '../render/geometry'

const W = 1600
const H = 1200

// Each palette: two gradient stops, a base shadow tone and three accent colors.
const PALETTES: { bg: [string, string]; shapes: [string, string, string] }[] = [
  { bg: ['#f6b78a', '#7a3b5e'], shapes: ['#ffd9a8', '#c8556b', '#3d2a5c'] },
  { bg: ['#8fd3c7', '#1f4f6b'], shapes: ['#e8f5c8', '#3aa6a0', '#173a5a'] },
  { bg: ['#f2d6e4', '#6a5acd'], shapes: ['#fff0c9', '#e58fb4', '#4a3c9c'] },
  { bg: ['#f7e08a', '#c0522d'], shapes: ['#fff6cf', '#e8863a', '#7d2e1f'] },
  { bg: ['#b9c9a3', '#2f4a3a'], shapes: ['#eef2c9', '#7fa36b', '#1f3328'] },
  { bg: ['#c4b5e8', '#232a52'], shapes: ['#f3e3ff', '#7a8de0', '#14183a'] },
]

// Deterministic pseudo-random so artworks are identical every load.
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function paint(ctx: OffscreenCanvasRenderingContext2D, index: number): void {
  const p = PALETTES[index]
  const rand = rng(1000 + index * 77)
  const base = ctx.createLinearGradient(0, 0, W * rand(), H)
  base.addColorStop(0, p.bg[0])
  base.addColorStop(1, p.bg[1])
  ctx.fillStyle = base
  ctx.fillRect(0, 0, W, H)

  // Pre-softened radial gradients (no ctx.filter, which Safari ignores and which is slow).
  for (let i = 0; i < 9; i++) {
    const x = rand() * W
    const y = rand() * H
    const r = 160 + rand() * 360
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const c = p.shapes[i % 3]
    g.addColorStop(0, c)
    g.addColorStop(0.45, `${c}80`)
    g.addColorStop(1, `${c}00`)
    ctx.globalAlpha = 0.45 + rand() * 0.4
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 4; i++) {
    const x = rand() * W
    const y = rand() * H
    const rx = 180 + rand() * 280
    const ry = 80 + rand() * 160
    const angle = rand() * Math.PI
    const c = p.shapes[(i + 1) % 3]
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
    g.addColorStop(0, c)
    g.addColorStop(0.5, `${c}60`)
    g.addColorStop(1, `${c}00`)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(1, ry / rx)
    ctx.globalAlpha = 0.3 + rand() * 0.25
    ctx.fillStyle = g
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2)
    ctx.restore()
  }
  ctx.globalAlpha = 1

  // Soft vignette for a film look.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.35)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, W, H)

  // Light grain.
  for (let i = 0; i < 1500; i++) {
    ctx.globalAlpha = rand() * 0.1
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000'
    ctx.fillRect(rand() * W, rand() * H, 3, 3)
  }
  ctx.globalAlpha = 1
}

export async function createSamplePhotos(): Promise<Photo[]> {
  const photos: Photo[] = []
  for (let i = 0; i < PALETTES.length; i++) {
    await whenIdle() // one sample per idle slice
    const canvas = new OffscreenCanvas(W, H)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not available in this browser')
    paint(ctx, i)
    const preview = await createImageBitmap(canvas)
    photos.push({
      id: crypto.randomUUID(),
      name: `Sample ${i + 1}`,
      file: null,
      preview,
      width: W,
      height: H,
      landing: defaultLanding(i),
      sample: true,
    })
  }
  return photos
}
