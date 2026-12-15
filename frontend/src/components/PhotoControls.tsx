import { ArrowLeft, ArrowRight, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from './Button'
import styles from './PhotoControls.module.css'

export interface PhotoControlsProps {
  hasSelection: boolean
  canMoveEarlier: boolean
  canMoveLater: boolean
  disabled: boolean
  onMoveEarlier(): void
  onMoveLater(): void
  onReplace(): void
  onRemove(): void
}

export function PhotoControls({
  hasSelection,
  canMoveEarlier,
  canMoveLater,
  disabled,
  onMoveEarlier,
  onMoveLater,
  onReplace,
  onRemove,
}: PhotoControlsProps) {
  const off = disabled || !hasSelection
  return (
    <div className={styles.controls} role="group" aria-label="Selected photo">
      <Button variant="glass" size="sm" disabled={off || !canMoveEarlier} onClick={onMoveEarlier}>
        <ArrowLeft aria-hidden="true" />
        Move earlier
      </Button>
      <Button variant="glass" size="sm" disabled={off || !canMoveLater} onClick={onMoveLater}>
        Move later
        <ArrowRight aria-hidden="true" />
      </Button>
      <Button variant="glass" size="sm" disabled={off} onClick={onReplace}>
        <RefreshCw aria-hidden="true" />
        Replace
      </Button>
      <Button variant="glass" size="sm" disabled={off} onClick={onRemove} className={styles.remove}>
        <Trash2 aria-hidden="true" />
        Remove
      </Button>
    </div>
  )
}
