import { motion } from 'motion/react'
import { useId } from 'react'
import type { Format, Quality } from '../types'
import styles from './FormatPicker.module.css'

export interface FormatPickerProps {
  format: Format
  quality: Quality
  can4k: boolean
  disabled: boolean
  onFormat(format: Format): void
  onQuality(quality: Quality): void
}

interface Option<T extends string> {
  value: T
  label: string
  hint?: string
  unavailable?: boolean
}

interface SegmentedProps<T extends string> {
  legend: string
  name: string
  value: T
  options: Option<T>[]
  onChange(value: T): void
}

const UNSUPPORTED = 'Not supported on this device'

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
          const descId = o.unavailable ? `${uid}-unavailable-desc` : undefined
          return (
            <label
              key={o.value}
              className={`${styles.option} ${checked ? styles.checked : ''} ${o.unavailable ? styles.unavailable : ''}`}
              title={o.unavailable ? UNSUPPORTED : o.hint}
            >
              <input
                type="radio"
                className={styles.input}
                name={`${uid}-${name}`}
                value={o.value}
                checked={checked}
                disabled={o.unavailable}
                aria-describedby={descId}
                onChange={() => onChange(o.value)}
              />
              {checked && (
                <motion.span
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
      {options.some((o) => o.unavailable) && (
        <span id={`${uid}-unavailable-desc`} className="visually-hidden">
          {UNSUPPORTED}
        </span>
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
          { value: '4k', label: '4K', unavailable: !can4k },
        ]}
      />
    </fieldset>
  )
}
