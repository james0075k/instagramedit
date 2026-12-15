import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePlayback } from '../../src/playback/usePlayback'

describe('usePlayback', () => {
  it('starts paused at 0', () => {
    const { result } = renderHook(() => usePlayback(1000))
    expect(result.current.playing).toBe(false)
    expect(result.current.timeMs).toBe(0)
  })

  it('clamps seek to [0, total]', () => {
    const { result } = renderHook(() => usePlayback(1000))
    act(() => result.current.seek(-10))
    expect(result.current.timeMs).toBe(0)
    act(() => result.current.seek(1001))
    expect(result.current.timeMs).toBe(1000)
    act(() => result.current.seek(420))
    expect(result.current.timeMs).toBe(420)
    expect(result.current.clock.time()).toBe(420)
  })

  it('play from the end restarts at 0; pause and toggle flip playing', () => {
    const { result } = renderHook(() => usePlayback(1000))
    act(() => result.current.seek(1000))
    act(() => result.current.play())
    expect(result.current.playing).toBe(true)
    expect(result.current.timeMs).toBe(0)
    act(() => result.current.pause())
    expect(result.current.playing).toBe(false)
    act(() => result.current.toggle())
    expect(result.current.playing).toBe(true)
    act(() => result.current.toggle())
    expect(result.current.playing).toBe(false)
  })

  it('clamps the current time when the total shrinks', () => {
    const { result, rerender } = renderHook(({ total }) => usePlayback(total), { initialProps: { total: 1000 } })
    act(() => result.current.seek(900))
    rerender({ total: 500 })
    expect(result.current.timeMs).toBe(500)
  })
})

describe('usePlayback autoplay', () => {
  it('starts playing once when autoplay turns true', () => {
    const { result, rerender } = renderHook(({ auto }) => usePlayback(1000, { autoplay: auto }), {
      initialProps: { auto: false },
    })
    expect(result.current.playing).toBe(false)
    rerender({ auto: true })
    expect(result.current.playing).toBe(true)
    act(() => result.current.pause())
    rerender({ auto: true })
    expect(result.current.playing).toBe(false)
  })

  it('does not autoplay under reduced motion', () => {
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') }) as MediaQueryList) as typeof window.matchMedia
    try {
      const { result } = renderHook(() => usePlayback(1000, { autoplay: true }))
      expect(result.current.playing).toBe(false)
    } finally {
      window.matchMedia = original
    }
  })
})

describe('usePlayback looping', () => {
  let queue: FrameRequestCallback[] = []
  const frame = (now: number) => {
    const cbs = queue
    queue = []
    act(() => cbs.forEach((cb) => cb(now)))
  }

  afterEach(() => vi.unstubAllGlobals())

  function stubRaf() {
    queue = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
  }

  it('stops at the end without loop', () => {
    stubRaf()
    const { result } = renderHook(() => usePlayback(150))
    act(() => result.current.play())
    frame(0)
    frame(100)
    frame(200)
    expect(result.current.playing).toBe(false)
    expect(result.current.timeMs).toBe(150)
  })

  it('wraps to the start with loop and keeps playing', () => {
    stubRaf()
    const { result } = renderHook(() => usePlayback(150, { loop: true }))
    act(() => result.current.play())
    frame(0)
    frame(100)
    frame(200)
    expect(result.current.playing).toBe(true)
    expect(result.current.clock.time()).toBe(50)
  })
})
