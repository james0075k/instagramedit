import { RotateCcw } from 'lucide-react'
import { useId, type CSSProperties } from 'react'
import { Button } from './Button'
import styles from './DurationControl.module.css'

export interface DurationControlProps {
  scale: number
  totalMs: number
  disabled: boolean
  onChange(scale: number): void
}

export function DurationControl({ scale, totalMs, disabled, onChange }: DurationControlProps) {
  const id = useId()
  const value = Math.round(scale * 100)
  const seconds = `${(totalMs / 1000).toFixed(1)} s`
  const fill = ((value - 50) / 150) * 100

  return (
    <div className={styles.control}>
      <div className={styles.row}>
        <label htmlFor={id} className={styles.label}>
          Duration
        </label>
        <span className={styles.value} aria-hidden="true">
          {seconds}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className={styles.range}
        min={50}
        max={200}
        step={5}
        value={value}
        disabled={disabled}
        aria-valuetext={`${seconds}, ${value / 100} times the default length`}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
      />
      <div className={styles.row}>
        <span className={styles.end} aria-hidden="true">
          Faster
        </span>
        <Button variant="ghost" size="sm" disabled={disabled || value === 100} onClick={() => onChange(1)}>
          <RotateCcw aria-hidden="true" />
          Default
        </Button>
        <span className={styles.end} aria-hidden="true">
          Slower
        </span>
      </div>
    </div>
  )
}
