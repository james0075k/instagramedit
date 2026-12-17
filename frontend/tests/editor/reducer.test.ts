import { describe, expect, it, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { DEFAULT_SETTINGS, editorReducer, initialState } from '../../src/editor/reducer'
import type { EditorState } from '../../src/editor/reducer'
import { useEditor } from '../../src/editor/useEditor'
import type { Photo, Settings } from '../../src/types'

function mk(id: string, sample = false): Photo {
  return {
    id,
    name: id,
    file: null,
    preview: { close: vi.fn() } as unknown as ImageBitmap,
    width: 10,
    height: 10,
    landing: { x: 50, y: 50 },
    sample,
  }
}
const ids = (s: EditorState) => s.photos.map((p) => p.id)

describe('editorReducer', () => {
  it('add over samples replaces them and clears selection', () => {
    const samples = [mk('s1', true), mk('s2', true)]
    const s0 = { ...initialState(samples), selectedId: 's1' }
    const s = editorReducer(s0, { type: 'add', photos: [mk('a')] })
    expect(ids(s)).toEqual(['a'])
    expect(s.selectedId).toBeNull()
  })
  it('add to user photos appends', () => {
    const s0 = initialState([mk('a'), mk('b')])
    expect(ids(editorReducer(s0, { type: 'add', photos: [mk('c')] }))).toEqual(['a', 'b', 'c'])
  })
  it('add 60 truncates to 50', () => {
    const many = Array.from({ length: 60 }, (_, i) => mk('p' + i))
    expect(editorReducer(initialState([]), { type: 'add', photos: many }).photos).toHaveLength(50)
  })
  it('move first with -1 is a no-op, otherwise swaps', () => {
    const s0 = initialState([mk('a'), mk('b'), mk('c')])
    expect(editorReducer(s0, { type: 'move', id: 'a', delta: -1 })).toBe(s0)
    expect(ids(editorReducer(s0, { type: 'move', id: 'a', delta: 1 }))).toEqual(['b', 'a', 'c'])
  })
  it('reorder 0 to 2', () => {
    const s0 = initialState([mk('a'), mk('b'), mk('c')])
    expect(ids(editorReducer(s0, { type: 'reorder', from: 0, to: 2 }))).toEqual(['b', 'c', 'a'])
  })
  it('replace keeps landing and position', () => {
    const a = { ...mk('a'), landing: { x: 10, y: 20 } }
    const s0 = initialState([a, mk('b')])
    const s = editorReducer(s0, { type: 'replace', id: 'a', photo: mk('z') })
    expect(ids(s)).toEqual(['z', 'b'])
    expect(s.photos[0].landing).toEqual({ x: 10, y: 20 })
  })
  it('setLanding clamps', () => {
    const s = editorReducer(initialState([mk('a')]), { type: 'setLanding', id: 'a', landing: { x: -5, y: 140 } })
    expect(s.photos[0].landing).toEqual({ x: 0, y: 100 })
  })
  it('clamps durationScale and trims text', () => {
    const s0 = initialState([])
    expect(editorReducer(s0, { type: 'setSettings', patch: { durationScale: 3 } }).settings.durationScale).toBe(2)
    expect(editorReducer(s0, { type: 'setSettings', patch: { durationScale: 0.1 } }).settings.durationScale).toBe(0.5)
    const t = editorReducer(s0, { type: 'setSettings', patch: { textLeft: 'x'.repeat(60), textRight: 'a ' } })
    expect(t.settings.textLeft).toHaveLength(40)
    expect(t.settings.textRight).toBe('a ')
    expect(t.settings.format).toBe(DEFAULT_SETTINGS.format)
  })
  it('defaults captions to the middle and sanitises caption settings', () => {
    const s0 = initialState([])
    expect(s0.settings.textLeftPos.x).toBe(50)
    expect(s0.settings.textRightPos.x).toBe(50)
    expect(s0.settings.textRightPos.y).toBeGreaterThan(s0.settings.textLeftPos.y)
    const t = editorReducer(s0, { type: 'setSettings', patch: { textScale: 9, textLeftPos: { x: -10, y: 300 } } })
    expect(t.settings.textScale).toBe(2)
    expect(t.settings.textLeftPos).toEqual({ x: 0, y: 100 })
    expect(editorReducer(s0, { type: 'setSettings', patch: { textScale: Number.NaN } }).settings.textScale).toBe(1)
    // A session saved before captions could move restores with the middle positions.
    const old = { format: 'vertical', quality: 'hd', durationScale: 1, textLeft: 'Hi', textRight: '' } as unknown as Settings
    const r = editorReducer(s0, { type: 'setSettings', patch: old })
    expect(r.settings.textLeftPos).toEqual(DEFAULT_SETTINGS.textLeftPos)
    expect(r.settings.fontId).toBe(DEFAULT_SETTINGS.fontId)
  })
  it('ignores everything but setExporting while exporting', () => {
    const s0 = editorReducer(initialState([mk('a')]), { type: 'setExporting', value: true })
    expect(s0.exporting).toBe(true)
    expect(editorReducer(s0, { type: 'remove', id: 'a' })).toBe(s0)
    expect(editorReducer(s0, { type: 'setExporting', value: false }).exporting).toBe(false)
  })
  it('removing the selected photo clears selection', () => {
    const s0 = { ...initialState([mk('a'), mk('b')]), selectedId: 'a' }
    const s = editorReducer(s0, { type: 'remove', id: 'a' })
    expect(s.selectedId).toBeNull()
    expect(ids(s)).toEqual(['b'])
    const s1 = editorReducer({ ...s0, selectedId: 'b' }, { type: 'remove', id: 'a' })
    expect(s1.selectedId).toBe('b')
  })
  it('resetSamples restores samples and clears selection', () => {
    const s0 = { ...initialState([mk('a')]), selectedId: 'a' }
    const s = editorReducer(s0, { type: 'resetSamples', photos: [mk('s', true)] })
    expect(ids(s)).toEqual(['s'])
    expect(s.selectedId).toBeNull()
  })
})

describe('useEditor', () => {
  it('closes previews of removed user photos but not samples', () => {
    const samples = [mk('s1', true)]
    const a = mk('a')
    const { result } = renderHook(() => useEditor(samples))
    act(() => result.current[1]({ type: 'add', photos: [a] }))
    expect(samples[0].preview.close).not.toHaveBeenCalled()
    act(() => result.current[1]({ type: 'remove', id: 'a' }))
    expect(a.preview.close).toHaveBeenCalledTimes(1)
  })
  it('closes the old preview on replace and all user previews on unmount', () => {
    const a = mk('a')
    const b = mk('b')
    const c = mk('c')
    const { result, unmount } = renderHook(() => useEditor([mk('s', true)]))
    act(() => result.current[1]({ type: 'add', photos: [a, b] }))
    act(() => result.current[1]({ type: 'replace', id: 'a', photo: c }))
    expect(a.preview.close).toHaveBeenCalledTimes(1)
    unmount()
    expect(b.preview.close).toHaveBeenCalledTimes(1)
    expect(c.preview.close).toHaveBeenCalledTimes(1)
  })
})

describe('video clips', () => {
  const bmp = () => ({ close: vi.fn() }) as unknown as ImageBitmap
  const vid = (id: string): Photo => ({
    ...mk(id),
    clip: { url: `blob:${id}`, durationMs: 8000, clipMs: 8000, endFrame: bmp() },
  })

  it('videos mode keeps at most 10 videos and takes no photos', () => {
    const v = editorReducer(initialState([]), { type: 'setMode', mode: 'video' })
    const s = editorReducer(v, { type: 'add', photos: [mk('p'), ...Array.from({ length: 12 }, (_, i) => vid(`v${i}`))] })
    expect(s.photos).toHaveLength(10)
    expect(s.photos.every((p) => p.clip)).toBe(true)
  })

  it('photos mode takes no videos', () => {
    const s = editorReducer(initialState([]), { type: 'add', photos: [mk('p'), vid('v')] })
    expect(ids(s)).toEqual(['p'])
  })

  it('switching modes swaps the lists, so neither is lost, and clears the selection', () => {
    let s = editorReducer(initialState([]), { type: 'add', photos: [mk('p1'), mk('p2')] })
    s = editorReducer(s, { type: 'select', id: 'p1' })
    s = editorReducer(s, { type: 'setMode', mode: 'video' })
    expect(s.settings.mode).toBe('video')
    expect(s.photos).toEqual([])
    expect(ids({ ...s, photos: s.stash })).toEqual(['p1', 'p2'])
    expect(s.selectedId).toBeNull()
    s = editorReducer(s, { type: 'add', photos: [vid('v1'), vid('v2')] })
    s = editorReducer(s, { type: 'setMode', mode: 'photo' })
    expect(ids(s)).toEqual(['p1', 'p2'])
    expect(s.stash.map((p) => p.id)).toEqual(['v1', 'v2'])
    expect(editorReducer(s, { type: 'setMode', mode: 'photo' })).toBe(s)
  })

  it('setSettings never changes the mode, and samples go to the photo list', () => {
    let s = editorReducer(initialState([]), { type: 'setMode', mode: 'video' })
    s = editorReducer(s, { type: 'setSettings', patch: { mode: 'photo', format: 'vertical' } })
    expect(s.settings.mode).toBe('video')
    s = editorReducer(s, { type: 'resetSamples', photos: [mk('s1', true)] })
    expect(s.photos).toEqual([])
    expect(s.stash.map((p) => p.id)).toEqual(['s1'])
  })

  it('replace keeps the kind of the mode', () => {
    const s = editorReducer(initialState([]), { type: 'add', photos: [mk('p1'), mk('p2')] })
    expect(editorReducer(s, { type: 'replace', id: 'p1', photo: vid('v') })).toBe(s)
  })
})
