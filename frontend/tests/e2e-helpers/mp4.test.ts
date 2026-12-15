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

function largeBox(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(16)
  head.writeUInt32BE(1, 0)
  head.write(type, 4, 'latin1')
  head.writeBigUInt64BE(BigInt(16 + body.length), 8)
  return Buffer.concat([head, body])
}

function mvhdV1(timescale: number, duration: bigint): Buffer {
  // version 1: version/flags (4), creation (8), modification (8), timescale (4), duration (8)
  const b = Buffer.alloc(112)
  b[0] = 1
  b.writeUInt32BE(timescale, 20)
  b.writeBigUInt64BE(duration, 24)
  return box('mvhd', b)
}

function tkhdV1(w: number, h: number): Buffer {
  // version 1: 36 bytes of times/ids/duration, 8 reserved, 8 layer..volume, 36 matrix, then width and height
  const b = Buffer.alloc(96)
  b[0] = 1
  b.writeUInt32BE(w * 65536, 88)
  b.writeUInt32BE(h * 65536, 92)
  return box('tkhd', b)
}

describe('inspectMp4', () => {
  it('reads version 1 mvhd and tkhd', () => {
    const file = Buffer.concat([
      box('ftyp', Buffer.alloc(8)),
      box('moov', mvhdV1(90000, 315000n), box('trak', tkhdV1(2160, 2880))),
      box('mdat', Buffer.alloc(16)),
    ])
    const info = inspectMp4(file)
    expect(info.durationSec).toBeCloseTo(3.5, 9)
    expect(info.width).toBe(2160)
    expect(info.height).toBe(2880)
    expect(info.moovBeforeMdat).toBe(true)
  })

  it('follows 64-bit largesize boxes', () => {
    const file = Buffer.concat([
      box('ftyp', Buffer.alloc(8)),
      largeBox('moov', mvhd(1000, 2600), largeBox('trak', tkhd(1600, 1200))),
      largeBox('mdat', Buffer.alloc(32)),
      box('free', Buffer.alloc(4)),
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

  it('a largesize mdat before moov is still found and ordered', () => {
    const file = Buffer.concat([
      box('ftyp', Buffer.alloc(8)),
      largeBox('mdat', Buffer.alloc(32)),
      box('moov', mvhd(1000, 1000), box('trak', tkhd(10, 20))),
    ])
    const info = inspectMp4(file)
    expect(info.hasMoov).toBe(true)
    expect(info.moovBeforeMdat).toBe(false)
    expect(info.width).toBe(10)
  })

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
