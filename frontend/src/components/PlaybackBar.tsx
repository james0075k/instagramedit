import { Pause, Play } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import type { PlaybackClock } from '../playback/usePlayback'
import { Button } from './Button'
import styles from './PlaybackBar.module.css'

export interface PlaybackBarProps {
  playing: boolean
  totalMs: number
  clock: PlaybackClock
  disabled?: boolean
  onToggle(): void
  onSeek(ms: number): void
}

const fmt = (ms: number) => (ms / 1000).toFixed(1)

/** Play / pause, scrubber and time readout. Follows the clock itself so the rest of the app does not re-render per frame. */
export function PlaybackBar({ playing, totalMs, clock, disabled = false, onToggle, onSeek }: PlaybackBarProps) {
  const [t, setT] = useState(() => clock.time())

  useEffect(() => {
    setT(clock.time())
    return clock.subscribe(setT)
  }, [clock])

  const fill = totalMs > 0 ? (Math.min(t, totalMs) / totalMs) * 100 : 0

  return (
    <div className={`${styles.bar} glass`}>
      <Button
        variant="icon"
        className={styles.play}
        aria-label={playing ? 'Pause' : 'Play'}
        disabled={disabled || totalMs <= 0}
        onClick={onToggle}
      >
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </Button>
      <input
        type="range"
        className={styles.scrubber}
        aria-label="Timeline"
        min={0}
        max={Math.max(0, Math.round(totalMs))}
        step={10}
        value={Math.round(Math.min(t, totalMs))}
        disabled={disabled || totalMs <= 0}
        aria-valuetext={`${fmt(t)} of ${fmt(totalMs)} seconds`}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(e) => onSeek(Number(e.target.value))}
      />
      <span className={styles.time} aria-hidden="true">
        {fmt(t)} / {fmt(totalMs)} s
      </span>
    </div>
  )
}
