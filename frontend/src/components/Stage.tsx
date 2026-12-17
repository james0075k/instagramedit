import { m } from 'motion/react'
import { ImagePlus } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { EXPORT_PRESETS } from '../render/geometry'
import { frameAt, itemHolds } from '../render/timeline'
import type { PlaybackClock } from '../playback/usePlayback'
import type { Landing, Photo, Settings } from '../types'
import { PreviewCanvas } from './PreviewCanvas'
import type { CaptionKey } from '../render/renderer'
import { revealItem } from './reveal'
import styles from './Stage.module.css'

export interface StageProps {
  ready: boolean
  photos: Photo[]
  settings: Settings
  timeMs: number
  totalMs: number
  clock: PlaybackClock
  playing?: boolean
  highlightIndex?: number
  hint: string
  onLandingDrag?(landing: Landing): void
  onCaptionDrag?(key: CaptionKey, pos: Landing): void
  /** Playback controls, kept with the preview so both always fit on screen together. */
  controls?: ReactNode
  className?: string
  /** Content below the preview (the video settings). */
  children?: ReactNode
}

/** The live preview in a glass frame, with the format meta line and the editing hint. */
export function Stage({
  ready,
  photos,
  settings,
  timeMs,
  totalMs,
  clock,
  playing,
  highlightIndex,
  hint,
  onLandingDrag,
  onCaptionDrag,
  controls,
  className,
  children,
}: StageProps) {
  const { width, height } = EXPORT_PRESETS[settings.quality][settings.format]
  const ratio = settings.format === 'horizontal' ? '4:3' : '3:4'
  const ar = settings.format === 'horizontal' ? 4 / 3 : 3 / 4
  const state = frameAt(timeMs, itemHolds(photos, settings.durationScale), settings.durationScale)

  return (
    <section
      className={[styles.stage, className].filter(Boolean).join(' ')}
      aria-label="Preview"
      data-controls={controls ? '' : undefined}
      style={{ '--ar': ar } as CSSProperties}
    >
      <div className={styles.viewer}>
        <m.div variants={revealItem} className={`${styles.frameWrap} glass`}>
          <p className={styles.meta}>
            <span>{ratio}</span>
            <span aria-hidden="true">·</span>
            <span>
              {width} × {height}
            </span>
            <span aria-hidden="true">·</span>
            <span>{(totalMs / 1000).toFixed(1)} s</span>
          </p>
          <div className={styles.backdrop}>
            <div className={styles.frame} data-frame="">
              {!ready ? (
                <div className={styles.skeleton} aria-label="Loading sample photos" role="img" />
              ) : photos.length === 0 ? (
                <div className={styles.empty}>
                  <ImagePlus aria-hidden="true" />
                  <p>{settings.mode === 'video' ? 'Add 2 to 10 videos to start.' : 'Add 2 to 50 photos to start.'}</p>
                </div>
              ) : (
                <PreviewCanvas
                  photos={photos}
                  settings={settings}
                  state={state}
                  clock={clock}
                  playing={playing}
                  highlightIndex={highlightIndex}
                  onLandingDrag={onLandingDrag}
                  onCaptionDrag={onCaptionDrag}
                />
              )}
            </div>
          </div>
          <p className={styles.hint}>{hint}</p>
        </m.div>
        {controls}
      </div>
      {children}
    </section>
  )
}
