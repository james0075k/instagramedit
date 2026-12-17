import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import { videoFingerprint } from '../../src/export/fingerprint'
import type { Photo, Settings } from '../../src/types'

const photo = (id: string, x: number, y: number): Photo => ({
  id,
  name: `${id}.jpg`,
  file: null,
  preview: { width: 10, height: 10 } as unknown as ImageBitmap,
  width: 10,
  height: 10,
  landing: { x, y },
  sample: false,
})

const photos = (): Photo[] => [photo('a', 10, 20), photo('b', 30, 40), photo('c', 50, 60)]
const settings = (): Settings => ({ ...DEFAULT_SETTINGS })

describe('videoFingerprint', () => {
  it('is identical for identical inputs', () => {
    expect(videoFingerprint(photos(), settings())).toBe(videoFingerprint(photos(), settings()))
  })
  it('changes when order changes', () => {
    const p = photos()
    expect(videoFingerprint([p[1], p[0], p[2]], settings())).not.toBe(videoFingerprint(p, settings()))
  })
  it('changes when a landing changes', () => {
    const p = photos()
    p[1] = { ...p[1], landing: { x: 31, y: 40 } }
    expect(videoFingerprint(p, settings())).not.toBe(videoFingerprint(photos(), settings()))
  })
  it.each<[string, Partial<Settings>]>([
    ['format', { format: 'vertical' }],
    ['quality', { quality: '4k' }],
    ['durationScale', { durationScale: 1.5 }],
    ['textLeft', { textLeft: 'Summer' }],
    ['textRight', { textRight: '2026' }],
    ['fontId', { fontId: 'bebas-neue' }],
    ['textScale', { textScale: 1.5 }],
    ['textLeftPos', { textLeftPos: { x: 10, y: 10 } }],
    ['textRightPos', { textRightPos: { x: 90, y: 90 } }],
  ])('changes when %s changes', (_name, patch) => {
    expect(videoFingerprint(photos(), { ...settings(), ...patch })).not.toBe(
      videoFingerprint(photos(), settings()),
    )
  })
})
