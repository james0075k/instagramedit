import { describe, expect, it } from 'vitest'
import { rejectionMessage, validateFiles } from '../../src/photos/validate'

const f = (name: string, type = 'image/jpeg') => new File(['x'], name, { type })

describe('validateFiles', () => {
  it('limits 45 existing + 10 to 5 accepted and 5 limit rejections', () => {
    const files = Array.from({ length: 10 }, (_, i) => f(`a${i}.jpg`))
    const r = validateFiles(files, 45)
    expect(r.accepted.map((x) => x.name)).toEqual(['a0.jpg', 'a1.jpg', 'a2.jpg', 'a3.jpg', 'a4.jpg'])
    expect(r.rejected).toHaveLength(5)
    expect(r.rejected.every((x) => x.reason === 'limit')).toBe(true)
    expect(rejectionMessage(r.rejected)).toBe('5 photos were not added. The maximum is 50.')
  })
  it('uses singular for one', () => {
    const r = validateFiles([f('a.jpg')], 50)
    expect(rejectionMessage(r.rejected)).toBe('1 photo was not added. The maximum is 50.')
  })
  it('rejects non-images and accepts extension-only heic', () => {
    const r = validateFiles([f('notes.txt', 'text/plain'), f('photo.HEIC', '')], 0)
    expect(r.accepted.map((x) => x.name)).toEqual(['photo.HEIC'])
    expect(r.rejected).toEqual([{ name: 'notes.txt', reason: 'type' }])
    expect(rejectionMessage(r.rejected)).toBe('notes.txt is not a supported image.')
  })
  it('rejects empty type with unknown extension', () => {
    expect(validateFiles([f('x.bin', '')], 0).rejected[0].reason).toBe('type')
  })
})

describe('rejectionMessage', () => {
  it('returns null when empty', () => {
    expect(rejectionMessage([])).toBeNull()
  })
  it('joins several type rejections', () => {
    expect(
      rejectionMessage([
        { name: 'a.txt', reason: 'type' },
        { name: 'b.pdf', reason: 'type' },
      ]),
    ).toBe('a.txt and b.pdf are not supported images.')
  })
  it('describes decode failures', () => {
    expect(rejectionMessage([{ name: 'IMG_1.heic', reason: 'decode' }])).toBe(
      'IMG_1.heic could not be opened in this browser. Try JPEG or PNG.',
    )
    expect(
      rejectionMessage([
        { name: 'a.heic', reason: 'decode' },
        { name: 'b.heic', reason: 'decode' },
      ]),
    ).toBe('a.heic and b.heic could not be opened in this browser. Try JPEG or PNG.')
  })
  it('orders limit, type, decode with single spaces', () => {
    expect(
      rejectionMessage([
        { name: 'c.heic', reason: 'decode' },
        { name: 'a.txt', reason: 'type' },
        { name: 'z.jpg', reason: 'limit' },
      ]),
    ).toBe(
      '1 photo was not added. The maximum is 50. a.txt is not a supported image. c.heic could not be opened in this browser. Try JPEG or PNG.',
    )
  })
})
