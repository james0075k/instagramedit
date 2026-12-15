export interface Mp4Info {
  hasFtyp: boolean
  hasMoov: boolean
  moovBeforeMdat: boolean
  width: number
  height: number
  durationSec: number
}

interface Box {
  type: string
  start: number
  bodyStart: number
  end: number
}

const CONTAINERS = new Set(['moov', 'trak', 'mdia'])

function readBoxes(buf: Buffer, from: number, to: number): Box[] {
  const boxes: Box[] = []
  let pos = from
  while (pos + 8 <= to) {
    let size = buf.readUInt32BE(pos)
    const type = buf.toString('latin1', pos + 4, pos + 8)
    let header = 8
    if (size === 1) {
      if (pos + 16 > to) break
      size = Number(buf.readBigUInt64BE(pos + 8))
      header = 16
    } else if (size === 0) {
      size = to - pos
    }
    if (size < header) break
    const end = Math.min(to, pos + size)
    boxes.push({ type, start: pos, bodyStart: pos + header, end })
    pos += size
  }
  return boxes
}

/** Walks the top-level boxes and the moov tree, reading mvhd timing and the first video-sized tkhd. */
export function inspectMp4(buf: Buffer): Mp4Info {
  const top = readBoxes(buf, 0, buf.length)
  const ftyp = top.find((b) => b.type === 'ftyp')
  const moov = top.find((b) => b.type === 'moov')
  const mdat = top.find((b) => b.type === 'mdat')
  const info: Mp4Info = {
    hasFtyp: !!ftyp,
    hasMoov: !!moov,
    moovBeforeMdat: !!moov && !!mdat && moov.start < mdat.start,
    width: 0,
    height: 0,
    durationSec: 0,
  }
  if (!moov) return info

  const walk = (from: number, to: number) => {
    for (const box of readBoxes(buf, from, to)) {
      if (box.type === 'mvhd') {
        const v = buf[box.bodyStart]
        const o = box.bodyStart + (v === 1 ? 20 : 12)
        const timescale = buf.readUInt32BE(o)
        const duration = v === 1 ? Number(buf.readBigUInt64BE(o + 4)) : buf.readUInt32BE(o + 4)
        info.durationSec = timescale > 0 ? duration / timescale : 0
      } else if (box.type === 'tkhd') {
        const v = buf[box.bodyStart]
        // v0: version/flags, times, track id, reserved, duration (24) + reserved(8) + layer..volume(8) + matrix(36)
        const o = box.bodyStart + (v === 1 ? 88 : 76)
        const w = buf.readUInt32BE(o) / 65536
        const h = buf.readUInt32BE(o + 4) / 65536
        // Audio tracks have zero size; the first non-empty track is the video.
        if (info.width === 0 && w > 0 && h > 0) {
          info.width = w
          info.height = h
        }
      } else if (CONTAINERS.has(box.type)) {
        walk(box.bodyStart, box.end)
      }
    }
  }
  walk(moov.bodyStart, moov.end)
  return info
}
