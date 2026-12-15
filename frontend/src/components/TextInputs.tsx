import { useId } from 'react'
import styles from './TextInputs.module.css'

export interface TextInputsProps {
  left: string
  right: string
  disabled: boolean
  onChange(patch: { textLeft?: string; textRight?: string }): void
}

const MAX = 40

export function TextInputs({ left, right, disabled, onChange }: TextInputsProps) {
  const id = useId()
  return (
    <div className={styles.inputs}>
      <div className={styles.field}>
        <label htmlFor={`${id}-l`} className={styles.label}>
          Left text (optional)
        </label>
        <input
          id={`${id}-l`}
          className={styles.input}
          type="text"
          maxLength={MAX}
          value={left}
          disabled={disabled}
          autoComplete="off"
          placeholder="2026"
          onChange={(e) => onChange({ textLeft: e.target.value })}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-r`} className={styles.label}>
          Right text (optional)
        </label>
        <input
          id={`${id}-r`}
          className={styles.input}
          type="text"
          maxLength={MAX}
          value={right}
          disabled={disabled}
          autoComplete="off"
          placeholder="Recap"
          onChange={(e) => onChange({ textRight: e.target.value })}
        />
      </div>
    </div>
  )
}
