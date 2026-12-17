import { useCallback, useEffect, useRef } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { fontById, loadCaptionFont } from '../render/captionFont'
import { captionOptions } from '../render/captionOptions'
import { insetRect, landingFromPointer } from '../render/geometry'
import { layoutCaptions, renderFrame, type CaptionKey, type ImageSourceFn } from '../render/renderer'
import { ClipPlayers } from '../render/clipPlayers'
import { clipTimeAt, frameAt, itemHolds } from '../render/timeline'
import { liveClipsAt } from '../render/layers'
import { mediaSeconds } from '../photos/video'
import type { PlaybackClock } from '../playback/usePlayback'
import type { FrameState, Landing, Photo, Settings } from '../types'
import styles from './PreviewCanvas.module.css'

export interface PreviewCanvasProps {
  photos: Photo[]
  settings: Settings
  state: FrameState
  /** When given, the canvas redraws on every clock tick and `state` is only the paused fallback. */
  clock?: PlaybackClock
  /** Whether playback is running, so the on-screen clip plays instead of seeking. */
  playing?: boolean
  highlightIndex?: number
  onLandingDrag?(landing: Landing): void
  /** Moves a caption; position is its centre in percent of the frame. */
  onCaptionDrag?(key: CaptionKey, pos: Landing): void
}

const MAX_DPR = 2
const NUDGE = 5

type Drag = { pointerId: number; dx: number; dy: number; caption?: CaptionKey; halfW?: number; halfH?: number }
/** Extra grab margin around a caption, in CSS pixels. */
const CAPTION_GRAB_PX = 10
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))

export function PreviewCanvas({ photos, settings, state, clock, playing = false, highlightIndex, onLandingDrag, onCaptionDrag }: PreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const props = useRef({ photos, settings, state, clock, highlightIndex, playing })
  props.current = { photos, settings, state, clock, highlightIndex, playing }
  const players = useRef<ClipPlayers | null>(null)
  const drag = useRef<Drag | null>(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || canvas.width === 0 || canvas.height === 0) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const p = props.current
    const scale = p.settings.durationScale
    const holds = itemHolds(p.photos, scale)
    const t = p.clock?.time() ?? 0
    const frame = p.clock ? frameAt(t, holds, scale) : p.state
    // Every clip drawn big enough plays in a hidden player (looping once shrunk); tiny ones show a still frame.
    let liveEls = new Map<string, HTMLVideoElement>()
    if (players.current) {
      const { live, next } = p.clock ? liveClipsAt(t, p.photos, holds, scale, frame) : { live: [], next: null }
      liveEls = players.current.sync(
        live.flatMap((l) => (l.item.clip ? [{ id: l.item.id, url: l.item.clip.url, seconds: mediaSeconds(l.item.clip, l.ms) }] : [])),
        next?.clip ? { id: next.id, url: next.clip.url } : null,
        p.playing,
      )
    }
    const getImage: ImageSourceFn = (i) => {
      const ph = p.photos[i]
      if (!ph.clip) return ph.preview
      const el = liveEls.get(ph.id)
      if (el) return el
      return clipTimeAt(t, i, holds, scale) >= ph.clip.clipMs ? ph.clip.endFrame : ph.preview
    }
    try {
      renderFrame(ctx, canvas.width, canvas.height, p.photos, getImage, frame, {
        ...captionOptions(p.settings),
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

  // Players for video items live as long as the canvas; each decoded frame redraws.
  useEffect(() => {
    const pl = new ClipPlayers(() => draw())
    players.current = pl
    draw()
    return () => {
      players.current = null
      pl.dispose()
    }
  }, [draw])

  // Redraw on every prop change, every clock tick, and once the caption font arrives.
  useEffect(() => {
    draw()
  })
  useEffect(() => clock?.subscribe(draw), [clock, draw])
  const fontId = settings.fontId
  useEffect(() => {
    let active = true
    void loadCaptionFont(fontById(fontId)).then(() => active && draw())
    return () => {
      active = false
    }
  }, [draw, fontId])

  const editable = highlightIndex !== undefined && highlightIndex < photos.length - 1 && !!onLandingDrag

  function pointerLanding(clientX: number, clientY: number, d: Drag): Landing | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return landingFromPointer(clientX - rect.left - d.dx, clientY - rect.top - d.dy, rect.width, rect.height)
  }

  /** The caption under a point (CSS pixels), with its box in CSS pixels. */
  function captionAt(px: number, py: number) {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx || !onCaptionDrag) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || canvas.width === 0) return null
    const k = rect.width / canvas.width
    ctx.save()
    const boxes = layoutCaptions(ctx, canvas.width, canvas.height, captionOptions(settings))
    ctx.restore()
    // Later captions are drawn on top, so they win.
    for (const b of boxes.reverse()) {
      const cx = b.cx * k
      const cy = b.cy * k
      const hw = (b.w * k) / 2
      const hh = (b.h * k) / 2
      if (Math.abs(px - cx) <= hw + CAPTION_GRAB_PX && Math.abs(py - cy) <= hh + CAPTION_GRAB_PX) {
        return { key: b.key, cx, cy, hw, hh, pad: canvas.width * 0.04 * k }
      }
    }
    return null
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button > 0) return
    const canvas = event.currentTarget
    const rect = canvas.getBoundingClientRect()
    const px = event.clientX - rect.left
    const py = event.clientY - rect.top
    const hit = captionAt(px, py)
    if (hit) {
      drag.current = { pointerId: event.pointerId, dx: px - hit.cx, dy: py - hit.cy, caption: hit.key, halfW: hit.hw + hit.pad, halfH: hit.hh + hit.pad }
      event.preventDefault()
      try {
        canvas.setPointerCapture(event.pointerId)
      } catch {
        // Synthetic events in tests have no active pointer.
      }
      return
    }
    if (!editable || highlightIndex === undefined) return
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

  function captionPos(clientX: number, clientY: number, d: Drag): Landing | null {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    // The centre stays where the whole caption is still inside the frame.
    const cx = clamp(clientX - rect.left - d.dx, d.halfW ?? 0, rect.width - (d.halfW ?? 0))
    const cy = clamp(clientY - rect.top - d.dy, d.halfH ?? 0, rect.height - (d.halfH ?? 0))
    return { x: Math.round((cx / rect.width) * 1000) / 10, y: Math.round((cy / rect.height) * 1000) / 10 }
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    if (!d) {
      // Show a move cursor over draggable text.
      const rect = event.currentTarget.getBoundingClientRect()
      const over = captionAt(event.clientX - rect.left, event.clientY - rect.top) !== null
      event.currentTarget.style.cursor = over ? 'move' : ''
      return
    }
    if (d.pointerId !== event.pointerId) return
    if (d.caption) {
      const pos = captionPos(event.clientX, event.clientY, d)
      if (pos) onCaptionDrag?.(d.caption, pos)
      return
    }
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
