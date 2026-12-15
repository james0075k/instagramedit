import { m } from 'motion/react'
import { useId } from 'react'
import type { Format, Quality } from '../types'
import styles from './FormatPicker.module.css'

export interface FormatPickerProps {
  format: Format
  quality: Quality
  /** null while the device check is still running. */
  can4k: boolean | null
  disabled: boolean
  onFormat(format: Format): void
  onQuality(quality: Quality): void
}

interface Option<T extends string> {
  value: T
  label: string
  hint?: string
  /** Why the option cannot be chosen right now, if it cannot. */
  unavailable?: string
}

interface SegmentedProps<T extends string> {
  legend: string
  name: string
  value: T
  options: Option<T>[]
  onChange(value: T): void
}

const UNSUPPORTED = 'Not supported on this device'
const CHECKING = 'Checking...'

function Segmented<T extends string>({ legend, name, value, options, onChange }: SegmentedProps<T>) {
  const uid = useId()
  return (
    <div className={styles.field}>
      <span className={styles.legend} id={`${uid}-legend`}>
        {legend}
      </span>
      <div className={styles.segmented} role="radiogroup" aria-labelledby={`${uid}-legend`}>
        {options.map((o) => {
          const checked = o.value === value
          const descId = o.unavailable ? `${uid}-${o.value}-unavailable-desc` : undefined
          return (
            <label
              key={o.value}
              className={`${styles.option} ${checked ? styles.checked : ''} ${o.unavailable ? styles.unavailable : ''}`}
              title={o.unavailable ?? o.hint}
            >
              <input
                type="radio"
                className={styles.input}
                name={`${uid}-${name}`}
                value={o.value}
                checked={checked}
                disabled={o.unavailable !== undefined}
                aria-describedby={descId}
                onChange={() => onChange(o.value)}
              />
              {checked && (
                <m.span
                  layoutId={`${uid}-thumb`}
                  className={styles.thumb}
                  transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                  aria-hidden="true"
                />
              )}
              <span className={styles.text}>{o.label}</span>
            </label>
          )
        })}
      </div>
      {options.map(
        (o) =>
          o.unavailable && (
            <span key={o.value} id={`${uid}-${o.value}-unavailable-desc`} className="visually-hidden">
              {o.unavailable}
            </span>
          ),
      )}
    </div>
  )
}

/** Shape (Horizontal 4:3 / Vertical 3:4) and quality (HD / 4K) segmented controls. */
export function FormatPicker({ format, quality, can4k, disabled, onFormat, onQuality }: FormatPickerProps) {
  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className="visually-hidden">Video format</legend>
      <Segmented<Format>
        legend="Format"
        name="format"
        value={format}
        onChange={onFormat}
        options={[
          { value: 'horizontal', label: 'Horizontal', hint: '4:3' },
          { value: 'vertical', label: 'Vertical', hint: '3:4' },
        ]}
      />
      <Segmented<Quality>
        legend="Quality"
        name="quality"
        value={quality}
        onChange={onQuality}
        options={[
          { value: 'hd', label: 'HD' },
          { value: '4k', label: '4K', unavailable: can4k === null ? CHECKING : can4k ? undefined : UNSUPPORTED },
        ]}
      />
    </fieldset>
  )
}
