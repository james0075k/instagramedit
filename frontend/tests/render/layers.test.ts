import { describe, expect, it } from 'vitest'
import { layerScales, liveClipsAt, loopClipMs, LIVE_CLIP_SCALE } from '../../src/render/layers'
import { frameAt, holdWindow, holdsFor } from '../../src/render/timeline'

type Item = { id: string; clip?: { clipMs: number } }
const clipItem = (id: string, clipMs: number): Item => ({ id, clip: { clipMs } })
// 4 s clip, 2 s clip, photo, photo
const items: Item[] = [clipItem('v1', 4000), clipItem('v2', 2000), { id: 'p1' }, { id: 'p2' }]
const holds = holdsFor(items.map((i) => ({ clipMs: i.clip?.clipMs })), 1)
const live = (t: number) => liveClipsAt(t, items, holds, 1, frameAt(t, holds, 1))

describe('layerScales', () => {
  it('lists layers outer first, each 0.12 of its parent, down to the limit', () => {
    const settled = layerScales({ index: 2, progress: 1 }, 4, LIVE_CLIP_SCALE)
    expect(settled.map((l) => l.index)).toEqual([2, 1])
    expect(settled[1].scale).toBeCloseTo(0.12, 6)
    // As a transition starts the camera is zoomed in, so a third layer is big enough.
    expect(layerScales({ index: 2, progress: 0 }, 4, LIVE_CLIP_SCALE).map((l) => l.index)).toEqual([2, 1, 0])
  })
})

describe('loopClipMs', () => {
  it('is -1 before the clip goes full-screen, plays whole, then loops', () => {
    const start = holdWindow(1, holds, 1).start
    expect(loopClipMs(start - 1, 1, holds, 1, 2000)).toBe(-1)
    expect(loopClipMs(start + 500, 1, holds, 1, 2000)).toBe(500)
    expect(loopClipMs(start + 2500, 1, holds, 1, 2000)).toBe(500)
  })
})

describe('liveClipsAt', () => {
  it('the full-screen clip plays; the clip after it is loaded ahead', () => {
    const r = live(1000)
    expect(r.live.map((l) => l.item.id)).toEqual(['v1'])
    expect(r.live[0].ms).toBe(1000)
    expect(r.next?.id).toBe('v2')
  })

  it('a shrunk clip keeps playing, looping, next to the full-screen one', () => {
    const w = holdWindow(1, holds, 1)
    const r = live(w.start + 1000)
    expect(r.live.map((l) => l.item.id)).toEqual(['v2', 'v1'])
    const v1 = r.live.find((l) => l.item.id === 'v1')!
    expect(v1.ms).toBe((w.start + 1000 - holdWindow(0, holds, 1).start) % 4000)
    expect(r.next).toBeNull()
  })

  it('a clip shrunk to a few pixels stops playing', () => {
    // On p2, settled: v2 is 0.12 * 0.12 wide, v1 smaller still.
    const end = holdWindow(3, holds, 1).start + 10
    expect(live(end).live).toEqual([])
    // On p1, settled: v2 is the 0.12 inset and plays; v1 is too small.
    const onP1 = holdWindow(2, holds, 1).start + 10
    expect(live(onP1).live.map((l) => l.item.id)).toEqual(['v2'])
  })
})
