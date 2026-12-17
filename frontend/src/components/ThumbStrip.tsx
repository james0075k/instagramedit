import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { coverRect } from '../render/geometry'
import type { Photo } from '../types'
import { scrollFade, type ScrollFade } from './scrollFade'
import styles from './ThumbStrip.module.css'

export interface ThumbStripProps {
  photos: Photo[]
  selectedId: string | null
  disabled: boolean
  onSelect(id: string): void
  onReorder(from: number, to: number): void
}

const THUMB_CSS_PX = 64

/** Finds the single move that turns `prev` into `next` (Reorder swaps one item at a time). */
function diffMove(prev: string[], next: string[]): { from: number; to: number } | null {
  let i = 0
  while (i < prev.length && prev[i] === next[i]) i++
  let j = prev.length - 1
  while (j > i && prev[j] === next[j]) j--
  if (i >= j) return null
  return next[i] === prev[j] ? { from: j, to: i } : { from: i, to: j }
}

/** 4.2s, or 1:05 from a minute up. */
function formatClip(ms: number): string {
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)}s`
  const whole = Math.round(s)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function ThumbCanvas({ bitmap }: { bitmap: Photo['preview'] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const size = Math.round(THUMB_CSS_PX * dpr)
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx || !bitmap.width) return
    const c = coverRect(bitmap.width, bitmap.height, size, size)
    try {
      ctx.drawImage(bitmap, c.sx, c.sy, c.sw, c.sh, 0, 0, size, size)
    } catch {
      // A closed bitmap (photo just removed) cannot be drawn; the thumb unmounts next.
    }
  }, [bitmap])
  return <canvas ref={ref} className={styles.canvas} aria-hidden="true" />
}

interface ThumbItemProps {
  photo: Photo
  index: number
  count: number
  selected: boolean
  disabled: boolean
  onSelect(id: string): void
  onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void
}

function ThumbItem({ photo, index, count, selected, disabled, onSelect, onKeyDown }: ThumbItemProps) {
  const controls = useDragControls()

  // Mouse and pen drag straight away; touch keeps the strip scrollable and
  // reorders with Move earlier / Move later instead.
  function startDrag(event: PointerEvent<HTMLLIElement>) {
    if (disabled || event.pointerType === 'touch') return
    controls.start(event)
  }

  return (
    <Reorder.Item
      as="li"
      value={photo.id}
      className={styles.item}
      dragListener={false}
      dragControls={controls}
      onPointerDown={startDrag}
      whileDrag={{ scale: 1.08, zIndex: 2 }}
      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
      style={{ touchAction: 'pan-x' }}
    >
      <button
        type="button"
        className={`${styles.thumb} ${selected ? styles.selected : ''}`}
        aria-label={`${photo.clip ? 'Video' : 'Photo'} ${index + 1} of ${count}: ${photo.name}`}
        aria-pressed={selected}
        disabled={disabled}
        data-thumb-index={index}
        onClick={() => onSelect(photo.id)}
        onKeyDown={(event) => onKeyDown(event, index)}
      >
        <ThumbCanvas bitmap={photo.preview} />
        <span className={styles.badge} aria-hidden="true">
          {index + 1}
        </span>
        {photo.clip && (
          <span className={styles.videoBadge} aria-hidden="true">
            <svg viewBox="0 0 10 10" width="8" height="8"><path d="M2 1l7 4-7 4z" fill="currentColor" /></svg>
            {formatClip(photo.clip.clipMs)}
          </span>
        )}
      </button>
    </Reorder.Item>
  )
}

export function ThumbStrip({ photos, selectedId, disabled, onSelect, onReorder }: ThumbStripProps) {
  const listRef = useRef<HTMLOListElement>(null)
  const ids = photos.map((p) => p.id)
  const [fade, setFade] = useState<ScrollFade>('none')

  // Fade whichever edge hides more thumbnails, so a cut-off thumb reads as "scroll for more".
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const update = () => setFade(scrollFade(list.scrollLeft, list.clientWidth, list.scrollWidth))
    update()
    list.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(list)
    return () => {
      list.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [photos.length])

  function handleReorder(next: string[]) {
    const move = diffMove(ids, next)
    if (move) onReorder(move.from, move.to)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? photos.length - 1 : index + step
    if (target === index || target < 0 || target >= photos.length) return
    event.preventDefault()
    onSelect(photos[target].id)
    listRef.current?.querySelector<HTMLButtonElement>(`[data-thumb-index="${target}"]`)?.focus()
  }

  // Keep the selected thumbnail in view, scrolling only the strip (never the page).
  const selectedIndex = photos.findIndex((p) => p.id === selectedId)
  useEffect(() => {
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>(`[data-thumb-index="${selectedIndex}"]`)?.parentElement
    if (!list || !el) return
    const left = el.offsetLeft
    const right = left + el.offsetWidth
    let target: number | null = null
    if (left < list.scrollLeft) target = left - 8
    else if (right > list.scrollLeft + list.clientWidth) target = right - list.clientWidth + 8
    if (target === null) return
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (typeof list.scrollTo === 'function') list.scrollTo({ left: target, behavior: reduce ? 'auto' : 'smooth' })
    else list.scrollLeft = target
  }, [selectedIndex])

  return (
    <Reorder.Group
      ref={listRef}
      as="ol"
      axis="x"
      values={ids}
      onReorder={handleReorder}
      layoutScroll
      className={styles.strip}
      data-fade={fade}
      aria-label="Photos in order. Use the arrow keys to move between photos."
    >
      {photos.map((photo, index) => (
        <ThumbItem
          key={photo.id}
          photo={photo}
          index={index}
          count={photos.length}
          selected={photo.id === selectedId}
          disabled={disabled}
          onSelect={onSelect}
          onKeyDown={handleKeyDown}
        />
      ))}
    </Reorder.Group>
  )
}
