import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * A per-frame clock. Subscribers are called on every animation frame while
 * playing (and on every seek), so a canvas can redraw without React state.
 */
export interface PlaybackClock {
  time(): number
  subscribe(listener: (tMs: number) => void): () => void
}

export interface Playback {
  playing: boolean
  /** Current time, updated in React state at a throttled rate while playing. */
  timeMs: number
  clock: PlaybackClock
  play(): void
  pause(): void
  toggle(): void
  seek(ms: number): void
}

/** How often (ms) React state follows the clock while playing. */
const STATE_INTERVAL_MS = 250

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const clampTime = (t: number, total: number) => Math.min(Math.max(0, total), Math.max(0, Number.isFinite(t) ? t : 0))

export interface PlaybackOptions {
  /** Start playing the first time this becomes true (skipped under reduced motion). */
  autoplay?: boolean
  /** Wrap to the start at the end instead of stopping. */
  loop?: boolean
}

export function usePlayback(totalMs: number, options: PlaybackOptions = {}): Playback {
  const [playing, setPlaying] = useState(false)
  const [timeMs, setTimeMs] = useState(0)
  const timeRef = useRef(0)
  const totalRef = useRef(totalMs)
  const listeners = useRef(new Set<(t: number) => void>())
  const loopRef = useRef(options.loop ?? false)
  loopRef.current = options.loop ?? false

  const emit = useCallback((t: number) => {
    timeRef.current = t
    for (const l of listeners.current) l(t)
  }, [])

  const clock = useMemo<PlaybackClock>(
    () => ({
      time: () => timeRef.current,
      subscribe(listener) {
        listeners.current.add(listener)
        return () => {
          listeners.current.delete(listener)
        }
      },
    }),
    [],
  )

  // Keep the time inside the timeline when the timeline changes length.
  useEffect(() => {
    totalRef.current = totalMs
    if (timeRef.current > totalMs) {
      emit(clampTime(timeRef.current, totalMs))
      setTimeMs(timeRef.current)
    } else {
      emit(timeRef.current)
    }
  }, [totalMs, emit])

  const seek = useCallback(
    (ms: number) => {
      const t = clampTime(ms, totalRef.current)
      emit(t)
      setTimeMs(t)
    },
    [emit],
  )

  const play = useCallback(() => {
    if (timeRef.current >= totalRef.current) {
      emit(0)
      setTimeMs(0)
    }
    setPlaying(true)
  }, [emit])

  const pause = useCallback(() => {
    setPlaying(false)
    setTimeMs(timeRef.current)
  }, [])

  const toggle = useCallback(() => {
    if (playing) pause()
    else play()
  }, [playing, pause, play])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last: number | null = null
    let lastState = performance.now()
    const tick = (now: number) => {
      const dt = last === null ? 0 : Math.min(100, now - last)
      last = now
      const total = totalRef.current
      let t = Math.min(total, timeRef.current + dt)
      if (t >= total && loopRef.current && total > 0) {
        t = (timeRef.current + dt) % total
        emit(t)
        lastState = now
        setTimeMs(t)
        raf = requestAnimationFrame(tick)
        return
      }
      emit(t)
      if (t >= total) {
        setTimeMs(t)
        setPlaying(false)
        return
      }
      if (now - lastState >= STATE_INTERVAL_MS) {
        lastState = now
        setTimeMs(t)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, emit])

  // Autoplay fires once, the first time it becomes true (the samples finishing loading).
  const autoplay = options.autoplay ?? false
  const autoplayed = useRef(false)
  useEffect(() => {
    if (!autoplay || autoplayed.current) return
    autoplayed.current = true
    if (!prefersReducedMotion()) play()
  }, [autoplay, play])

  return { playing, timeMs, clock, play, pause, toggle, seek }
}
