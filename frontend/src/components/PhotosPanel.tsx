import { Film, ImagePlus, Images, Undo2 } from 'lucide-react'
import { lazy, Suspense, useRef } from 'react'
import { MAX_PHOTOS, MAX_VIDEOS } from '../config/site'
import type { Landing, MediaMode, Photo } from '../types'
import { Button } from './Button'
import { Panel } from './Panel'
import { LandingControl } from './LandingControl'
import { PhotoControls } from './PhotoControls'
import styles from './PhotosPanel.module.css'

// Reorder drags need the full animation engine, so the strip loads as its own chunk after first paint.
const ThumbStrip = lazy(() => import('./ThumbStrip').then((m) => ({ default: m.ThumbStrip })))

export interface PhotosPanelProps {
  photos: Photo[]
  selectedId: string | null
  disabled: boolean
  busy: boolean
  /** Import progress while photos are being added. */
  progress?: { done: number; total: number } | null
  canResetSamples: boolean
  onFiles(files: File[]): void
  onReplaceFile(file: File): void
  onSelect(id: string): void
  onReorder(from: number, to: number): void
  onMove(delta: -1 | 1): void
  onRemove(): void
  onResetSamples(): void
  /** Where the selected photo lands in the next one; null for the last photo or no selection. */
  landing?: Landing | null
  onLanding?(landing: Landing): void
  /** Photos or videos. Each mode keeps its own list. */
  mode?: MediaMode
  onMode?(mode: MediaMode): void
}

const ACCEPT: Record<MediaMode, string> = {
  photo: 'image/*,.heic,.heif',
  video: 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm',
}
const MODES = [
  { value: 'photo', label: 'Photos', Icon: Images },
  { value: 'video', label: 'Videos', Icon: Film },
] as const

/** Upload button, photo counter, the reorderable strip and the selected-photo actions. */
export function PhotosPanel(p: PhotosPanelProps) {
  const uploadRef = useRef<HTMLInputElement>(null)
  const replaceRef = useRef<HTMLInputElement>(null)
  const index = p.photos.findIndex((ph) => ph.id === p.selectedId)
  const onlySamples = p.photos.length > 0 && p.photos.every((ph) => ph.sample)
  const mode: MediaMode = p.mode ?? 'photo'
  const video = mode === 'video'

  return (
    <Panel
      title={video ? 'Videos' : 'Photos'}
      aside={
        <span className={styles.counter}>
          {onlySamples && <span className={styles.chip}>Samples</span>}
          {p.photos.length} / {video ? MAX_VIDEOS : MAX_PHOTOS}
        </span>
      }
    >
      {p.onMode && (
        <div className={styles.modes} role="radiogroup" aria-label="Make a video from">
          {MODES.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              className={`${styles.mode} ${mode === value ? styles.modeActive : ''}`}
              disabled={p.disabled || p.busy}
              onClick={() => mode !== value && p.onMode?.(value)}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
      <div className={styles.upload}>
        <Button
          variant="primary"
          size="lg"
          className={styles.uploadButton}
          disabled={p.disabled || p.busy}
          onClick={() => uploadRef.current?.click()}
        >
          {video ? <Film aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
          {p.busy && p.progress ? `Adding ${Math.min(p.progress.done + 1, p.progress.total)} of ${p.progress.total}` : video ? 'Upload videos' : 'Upload photos'}
        </Button>
        <p className={styles.limits}>{video ? `Add 2 to ${MAX_VIDEOS} videos` : `Add 2 to ${MAX_PHOTOS} photos`}</p>
        <input
          ref={uploadRef}
          data-testid="upload-input"
          className="visually-hidden"
          type="file"
          multiple
          accept={ACCEPT[mode]}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (files.length > 0) p.onFiles(files)
          }}
        />
        <input
          ref={replaceRef}
          data-testid="replace-input"
          className="visually-hidden"
          type="file"
          accept={ACCEPT[mode]}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) p.onReplaceFile(file)
          }}
        />
      </div>

      <Suspense fallback={<div style={{ minHeight: 86 }} aria-hidden="true" />}>
      <ThumbStrip
        photos={p.photos}
        selectedId={p.selectedId}
        disabled={p.disabled}
        onSelect={p.onSelect}
        onReorder={p.onReorder}
      />
      </Suspense>

      <PhotoControls
        hasSelection={index >= 0}
        canMoveEarlier={index > 0}
        canMoveLater={index >= 0 && index < p.photos.length - 1}
        disabled={p.disabled || p.busy}
        onMoveEarlier={() => p.onMove(-1)}
        onMoveLater={() => p.onMove(1)}
        onReplace={() => replaceRef.current?.click()}
        onRemove={p.onRemove}
      />

      {p.onLanding && (
        <LandingControl landing={p.landing ?? null} disabled={p.disabled || p.busy} onChange={p.onLanding} />
      )}

      {p.canResetSamples && (
        <button type="button" className={styles.reset} disabled={p.disabled || p.busy} onClick={p.onResetSamples}>
          <Undo2 aria-hidden="true" />
          Back to sample photos
        </button>
      )}
    </Panel>
  )
}
