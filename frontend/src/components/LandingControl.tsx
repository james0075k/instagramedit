import { MoveHorizontal, MoveVertical } from 'lucide-react'
import { useId, type CSSProperties } from 'react'
import type { Landing } from '../types'
import styles from './LandingControl.module.css'

export interface LandingControlProps {
  /** Landing spot of the selected photo inside the next one, or null when it has none (last photo, no selection). */
  landing: Landing | null
  disabled: boolean
  onChange(landing: Landing): void
}

const AXES = [
  { key: 'x', label: 'Horizontal', start: 'Left', end: 'Right', Icon: MoveHorizontal },
  { key: 'y', label: 'Vertical', start: 'Top', end: 'Bottom', Icon: MoveVertical },
] as const

/** Horizontal and vertical sliders for where the selected photo lands in the next one (drag on the preview does the same). */
export function LandingControl({ landing, disabled, onChange }: LandingControlProps) {
  const id = useId()
  const off = disabled || landing === null
  return (
    <fieldset className={styles.control} disabled={off} aria-describedby={`${id}-note`}>
      <legend className={styles.legend}>Position in next photo</legend>
      {AXES.map(({ key, label, start, end, Icon }) => {
        const value = landing ? Math.round(landing[key]) : 50
        return (
          <div key={key} className={styles.axis}>
            <div className={styles.row}>
              <label htmlFor={`${id}-${key}`} className={styles.label}>
                <Icon aria-hidden="true" />
                {label}
              </label>
              <span className={styles.value} aria-hidden="true">
                {landing ? `${value}%` : '-'}
              </span>
            </div>
            <input
              id={`${id}-${key}`}
              type="range"
              min={0}
              max={100}
              step={1}
              value={value}
              aria-valuetext={`${value}%, ${value < 34 ? start : value > 66 ? end : 'centre'}`}
              style={{ '--fill': `${value}%` } as CSSProperties}
              onChange={(e) => landing && onChange({ ...landing, [key]: Number(e.target.value) })}
            />
          </div>
        )
      })}
      <p id={`${id}-note`} className={styles.note}>
        {landing ? 'Or drag the highlighted photo on the preview.' : 'Select any photo except the last to move it.'}
      </p>
    </fieldset>
  )
}
