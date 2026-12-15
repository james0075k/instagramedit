import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { CAPTION_FONT } from '../render/captionFont'
import { insetRect, landingFromPointer } from '../render/geometry'
import { renderFrame, type ImageSourceFn } from '../render/renderer'
import { frameAt } from '../render/timeline'
import type { PlaybackClock } from '../playback/usePlayback'
import type { FrameState, Landing, Photo, Settings } from '../types'
import styles from './PreviewCanvas.module.css'

export interface PreviewCanvasProps {
  photos: Photo[]
  settings: Settings
  state: FrameState
  /** When given, the canvas redraws on every clock tick and `state` is only the paused fallback. */
  clock?: PlaybackClock
  highlightIndex?: number
  onLandingDrag?(landing: Landing): void
}

const MAX_DPR = 2
const NUDGE = 5

type Drag = { pointerId: number; dx: number; dy: number }

export function PreviewCanvas({ photos, settings, state, clock, highlightIndex, onLandingDrag }: PreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const props = useRef({ photos, settings, state, clock, highlightIndex })
  props.current = { photos, settings, state, clock, highlightIndex }
  const drag = useRef<Drag | null>(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || canvas.width === 0 || canvas.height === 0) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const p = props.current
    const frame = p.clock ? frameAt(p.clock.time(), p.photos.length, p.settings.durationScale) : p.state
    const getImage: ImageSourceFn = (i) => p.photos[i].preview
    try {
      renderFrame(ctx, canvas.width, canvas.height, p.photos, getImage, frame, {
        textLeft: p.settings.textLeft,
        textRight: p.settings.textRight,
        fontFamily: CAPTION_FONT,
        highlightIndex: p.highlightIndex,
      })
    } catch {
      // A bitmap closed mid-update (photo removed); the next render has the new list.
    }
  }, [])

  // Size the backing store to the element, at devicePixelRatio (max 2).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      draw()
    }
    resize()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', resize)
      return () => window.removeEventListener('resize', resize)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [draw])

  // Redraw on every prop change, every clock tick, and once the caption font arrives.
  useEffect(() => {
    draw()
  })
  useEffect(() => clock?.subscribe(draw), [clock, draw])
  useEffect(() => {
    let active = true
    document.fonts?.load(`48px ${CAPTION_FONT}`).then(
      () => active && draw(),
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [draw])

  const editable = highlightIndex !== undefined && highlightIndex < photos.length - 1 && !!onLandingDrag

  function pointerLanding(clientX: number, clientY: number, d: Drag): Landing | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return landingFromPointer(clientX - rect.left - d.dx, clientY - rect.top - d.dy, rect.width, rect.height)
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!editable || highlightIndex === undefined || event.button > 0) return
    const canvas = event.currentTarget
    const rect = canvas.getBoundingClientRect()
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const r = insetRect(photos[highlightIndex].landing, rect.width, rect.height)
    const inside = px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h
    // Grabbing the inset keeps the grab offset; tapping elsewhere centers it there.
    const d: Drag = {
      pointerId: event.pointerId,
      dx: inside ? px - (r.x + r.w / 2) : 0,
      dy: inside ? py - (r.y + r.h / 2) : 0,
    }
    drag.current = d
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Synthetic events in tests have no active pointer.
    }
    const landing = pointerLanding(event.clientX, event.clientY, d)
    if (landing) onLandingDrag?.(landing)
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.pointerId !== event.pointerId) return
    const landing = pointerLanding(event.clientX, event.clientY, d)
    if (landing) onLandingDrag?.(landing)
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Already released.
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!editable || highlightIndex === undefined) return
    const l = photos[highlightIndex].landing
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-NUDGE, 0],
      ArrowRight: [NUDGE, 0],
      ArrowUp: [0, -NUDGE],
      ArrowDown: [0, NUDGE],
    }
    const s = step[event.key]
    if (!s) return
    event.preventDefault()
    onLandingDrag?.({ x: Math.min(100, Math.max(0, l.x + s[0])), y: Math.min(100, Math.max(0, l.y + s[1])) })
  }

  const label = editable
    ? `Live preview. Photo ${(highlightIndex ?? 0) + 1} is highlighted inside photo ${(highlightIndex ?? 0) + 2}. Drag it, or use the arrow keys, to choose where it lands.`
    : 'Live preview of your photo pile up video'

  return (
    <canvas
      ref={canvasRef}
      className={`${styles.canvas} ${editable ? styles.editable : ''}`}
      role="img"
      aria-label={label}
      tabIndex={editable ? 0 : -1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    />
  )
}
