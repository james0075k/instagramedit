import { m } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from './Button'
import { useMotionExit, useMotionInitial } from './motionAvailability'
import styles from './ExportProgress.module.css'

export interface ExportProgressProps {
  /** 0..1 */
  progress: number
  onCancel(): void
}

const R = 26
const CIRC = 2 * Math.PI * R

/** Glass card with a progress ring, percent and Cancel, shown while a video is being made. */
export function ExportProgress({ progress, onCancel }: ExportProgressProps) {
  const initial = useMotionInitial({ opacity: 0, y: 24, scale: 0.96 })
  const exit = useMotionExit({ opacity: 0, y: 16, scale: 0.98 })
  const cancelRef = useRef<HTMLButtonElement>(null)
  // Everything behind the card is disabled while exporting, so Cancel takes focus.
  useEffect(() => cancelRef.current?.focus(), [])
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  return (
    <m.div
      role="group"
      aria-label="Making your video"
      className={`${styles.card} glass-strong`}
      initial={initial}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={exit}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
    >
      <div
        className={styles.ring}
        role="progressbar"
        aria-label="Video progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <defs>
            <linearGradient id="export-ring" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--accent-from)" />
              <stop offset="100%" stopColor="var(--accent-to)" />
            </linearGradient>
          </defs>
          <circle className={styles.track} cx="32" cy="32" r={R} />
          <circle
            className={styles.value}
            cx="32"
            cy="32"
            r={R}
            stroke="url(#export-ring)"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - pct / 100)}
          />
        </svg>
        <span className={styles.pct}>{pct}%</span>
      </div>
      <div className={styles.text}>
        <p className={styles.title}>Making your video</p>
        <p className={styles.sub}>Keep this tab open. Your photos stay on this device.</p>
      </div>
      <Button ref={cancelRef} variant="glass" size="sm" onClick={onCancel}>
        <X aria-hidden="true" />
        Cancel
      </Button>
    </m.div>
  )
}
