import { describe, expect, it } from 'vitest'
import { inspectMp4 } from '../../e2e/mp4'

function box(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(8 + body.length, 0)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}

function mvhd(timescale: number, duration: number): Buffer {
  const b = Buffer.alloc(100)
  b.writeUInt32BE(timescale, 12)
  b.writeUInt32BE(duration, 16)
  return box('mvhd', b)
}

function tkhd(w: number, h: number): Buffer {
  const b = Buffer.alloc(84)
  b.writeUInt32BE(w * 65536, 76)
  b.writeUInt32BE(h * 65536, 80)
  return box('tkhd', b)
}

describe('inspectMp4', () => {
  it('reads boxes, duration and video size', () => {
    const file = Buffer.concat([
      box('ftyp', Buffer.from('isom0000', 'latin1')),
      box('moov', mvhd(1000, 2600), box('trak', tkhd(1600, 1200))),
      box('mdat', Buffer.alloc(16)),
    ])
    expect(inspectMp4(file)).toEqual({
      hasFtyp: true,
      hasMoov: true,
      moovBeforeMdat: true,
      width: 1600,
      height: 1200,
      durationSec: 2.6,
    })
  })

  it('reports moov after mdat', () => {
    const file = Buffer.concat([
      box('ftyp', Buffer.alloc(8)),
      box('mdat', Buffer.alloc(16)),
      box('moov', mvhd(1000, 1000), box('trak', tkhd(10, 20))),
    ])
    expect(inspectMp4(file).moovBeforeMdat).toBe(false)
  })

  it('handles an empty buffer', () => {
    expect(inspectMp4(Buffer.alloc(0)).hasFtyp).toBe(false)
  })
})
