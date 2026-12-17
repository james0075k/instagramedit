import { describe, it, expect } from 'vitest'
import { isVideoFile, mediaSeconds } from '../../src/photos/video'
import { validateFiles, rejectionMessage } from '../../src/photos/validate'

const file = (name: string, type = '', size = 10) => new File([new Uint8Array(size)], name, { type })

describe('isVideoFile', () => {
  it('recognises video types and extensions, not images', () => {
    expect(isVideoFile(file('a.mp4', 'video/mp4'))).toBe(true)
    expect(isVideoFile(file('IMG_0001.MOV', 'video/quicktime'))).toBe(true)
    expect(isVideoFile(file('clip.webm'))).toBe(true)
    expect(isVideoFile(file('a.jpg', 'image/jpeg'))).toBe(false)
    expect(isVideoFile(file('a.avi', 'video/x-msvideo'))).toBe(false)
  })
})

describe('mediaSeconds', () => {
  it('plays from the start and never reaches the very end of the file', () => {
    expect(mediaSeconds({ durationMs: 5000 }, 0)).toBe(0)
    expect(mediaSeconds({ durationMs: 5000 }, 1500)).toBe(1.5)
    expect(mediaSeconds({ durationMs: 5000 }, 5000)).toBe(4.95)
  })
})

describe('validateFiles by mode', () => {
  it('videos mode takes 2 to 10 videos and no photos', () => {
    const files = [file('p.png', 'image/png'), ...Array.from({ length: 12 }, (_, i) => file(`v${i}.mp4`, 'video/mp4'))]
    const r = validateFiles(files, 0, 'video')
    expect(r.accepted).toHaveLength(10)
    expect(r.rejected.map((x) => x.reason)).toEqual(['wrongMode', 'limit', 'limit'])
    expect(rejectionMessage(r.rejected, 'video')).toBe(
      '2 videos were not added. The maximum is 10. p.png is a photo. Switch to Photos to add photos.',
    )
  })
  it('photos mode refuses videos and points to Videos', () => {
    const r = validateFiles([file('a.mp4', 'video/mp4'), file('b.mov', 'video/quicktime'), file('p.jpg', 'image/jpeg')], 0, 'photo')
    expect(r.accepted.map((f) => f.name)).toEqual(['p.jpg'])
    expect(rejectionMessage(r.rejected, 'photo')).toBe('a.mp4 and b.mov are videos. Switch to Videos to add videos.')
  })
  it('counts videos already added and refuses files over 1 GB', () => {
    expect(validateFiles([file('v.mp4', 'video/mp4')], 10, 'video').rejected[0].reason).toBe('limit')
    const big = file('big.mp4', 'video/mp4')
    Object.defineProperty(big, 'size', { value: 2 * 1024 ** 3 })
    expect(validateFiles([big], 0, 'video').rejected[0].reason).toBe('size')
  })
})
