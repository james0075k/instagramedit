import { afterEach, describe, expect, it, vi } from 'vitest'
import { FullResCache, loadPhotos, loadPreview } from '../../src/photos/load'
import type { Photo } from '../../src/types'

type Bmp = { width: number; height: number; close: ReturnType<typeof vi.fn> }
const bmp = (width: number, height: number): Bmp => ({ width, height, close: vi.fn() })
const file = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

afterEach(() => vi.unstubAllGlobals())

describe('loadPreview', () => {
  it('decodes the file once (with EXIF orientation) and resizes from that bitmap', async () => {
    const full = bmp(8000, 6000)
    const small = bmp(1280, 960)
    const cib = vi.fn().mockResolvedValueOnce(full).mockResolvedValueOnce(small)
    vi.stubGlobal('createImageBitmap', cib)
    const f = file('a.jpg')
    const r = await loadPreview(f)
    expect(cib).toHaveBeenCalledTimes(2)
    expect(cib.mock.calls[0][0]).toBe(f)
    expect(cib.mock.calls[0][1]).toEqual({ imageOrientation: 'from-image' })
    // The second call resizes the already-decoded bitmap: no second decode of the file.
    expect(cib.mock.calls[1][0]).toBe(full)
    expect(cib.mock.calls[1][1]).toMatchObject({ resizeWidth: 1280, resizeHeight: 960, resizeQuality: 'high' })
    expect(full.close).toHaveBeenCalled()
    expect(small.close).not.toHaveBeenCalled()
    expect(r.width).toBe(8000)
    expect(r.height).toBe(6000)
    expect(r.preview).toBe(small)
  })
  it('keeps the decoded bitmap when it is already small enough', async () => {
    const full = bmp(1000, 800)
    const cib = vi.fn().mockResolvedValueOnce(full)
    vi.stubGlobal('createImageBitmap', cib)
    const r = await loadPreview(file('a.jpg'))
    expect(cib).toHaveBeenCalledTimes(1)
    expect(r.preview).toBe(full)
    expect(full.close).not.toHaveBeenCalled()
  })
  it('keeps panorama aspect', async () => {
    const cib = vi.fn().mockResolvedValueOnce(bmp(6000, 600)).mockResolvedValueOnce(bmp(1280, 128))
    vi.stubGlobal('createImageBitmap', cib)
    await loadPreview(file('p.jpg'))
    expect(cib.mock.calls[1][1]).toMatchObject({ resizeWidth: 1280, resizeHeight: 128 })
  })
  it('closes the decoded bitmap if the resize fails', async () => {
    const full = bmp(8000, 6000)
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValueOnce(full).mockRejectedValueOnce(new Error('oom')))
    await expect(loadPreview(file('a.jpg'))).rejects.toMatchObject({ name: 'DecodeError' })
    expect(full.close).toHaveBeenCalled()
  })
  it('throws DecodeError on failure', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('bad')))
    await expect(loadPreview(file('a.jpg'))).rejects.toMatchObject({ name: 'DecodeError' })
  })
})

describe('loadPhotos', () => {
  it('turns decode failures into rejections and keeps order', async () => {
    const cib = vi.fn(async (src: File | Bmp, opts?: { resizeWidth?: number }) => {
      if (src instanceof File && src.name === 'bad.jpg') throw new Error('nope')
      return opts?.resizeWidth ? bmp(opts.resizeWidth, 100) : bmp(1000, 800)
    })
    vi.stubGlobal('createImageBitmap', cib)
    const r = await loadPhotos([file('a.jpg'), file('bad.jpg'), file('c.jpg')], 2)
    expect(r.photos.map((p) => p.name)).toEqual(['a.jpg', 'c.jpg'])
    expect(r.rejected).toEqual([{ name: 'bad.jpg', reason: 'decode' }])
    expect(r.photos[0].sample).toBe(false)
    expect(r.photos[0].id).not.toBe(r.photos[1].id)
    expect(r.photos[0].landing).toBeDefined()
  })
  it('reports progress after each file, including failures', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async (src: File) => {
      if (src.name === 'bad.jpg') throw new Error('nope')
      return bmp(100, 80)
    }))
    const onProgress = vi.fn()
    await loadPhotos([file('a.jpg'), file('bad.jpg'), file('c.jpg')], 0, onProgress)
    expect(onProgress.mock.calls).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
      [3, 3],
    ])
  })
})

const photo = (id: string, w = 4000, h = 3000): Photo => ({
  id,
  name: id,
  file: file(id),
  preview: bmp(1280, 960) as unknown as ImageBitmap,
  width: w,
  height: h,
  landing: { x: 0, y: 0 },
  sample: false,
})

describe('FullResCache', () => {
  it('decodes once for repeated get and shares in-flight promise', async () => {
    const cib = vi.fn(async (_f: File, _o?: object) => bmp(1000, 750))
    vi.stubGlobal('createImageBitmap', cib)
    const c = new FullResCache()
    const p = photo('a')
    const [x, y] = await Promise.all([c.get(p, 1000, 750), c.get(p, 1000, 750)])
    await c.get(p, 1000, 750)
    expect(x).toBe(y)
    expect(cib).toHaveBeenCalledTimes(1)
  })
  it('covers the target, never upscaling', async () => {
    const cib = vi.fn(async (_f: File, _o?: object) => bmp(1, 1))
    vi.stubGlobal('createImageBitmap', cib)
    const c = new FullResCache()
    await c.get(photo('a', 4000, 3000), 1000, 1000)
    expect(cib.mock.calls[0][1]).toMatchObject({ resizeWidth: 1333, resizeHeight: 1000, resizeQuality: 'high' })
    await c.get(photo('b', 800, 600), 2000, 2000)
    expect(cib.mock.calls[1][1]).toMatchObject({ resizeWidth: 800, resizeHeight: 600 })
  })
  it('evicts and closes the least recently used', async () => {
    const made: Bmp[] = []
    vi.stubGlobal('createImageBitmap', vi.fn(async () => {
      const b = bmp(10, 10)
      made.push(b)
      return b
    }))
    const c = new FullResCache(3)
    const ps = ['a', 'b', 'c', 'd'].map((i) => photo(i))
    await c.get(ps[0], 10, 10)
    await c.get(ps[1], 10, 10)
    await c.get(ps[2], 10, 10)
    await c.get(ps[0], 10, 10)
    await c.get(ps[3], 10, 10)
    expect(made[1].close).toHaveBeenCalled()
    expect(made[0].close).not.toHaveBeenCalled()
  })
  it('returns preview for samples', async () => {
    const c = new FullResCache()
    const p = { ...photo('s'), file: null, sample: true }
    expect(await c.get(p, 100, 100)).toBe(p.preview)
  })
})
