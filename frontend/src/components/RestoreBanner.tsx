import { History } from 'lucide-react'
import { Button } from './Button'
import styles from './RestoreBanner.module.css'

export interface RestoreBannerProps {
  count: number
  disabled: boolean
  onRestore(): void
  onDismiss(): void
}

/** Offers the photos saved on this device from an earlier visit (for example after a phone discarded the tab). */
export function RestoreBanner({ count, disabled, onRestore, onDismiss }: RestoreBannerProps) {
  return (
    <div className={`${styles.banner} glass`} role="region" aria-label="Restore your last photos">
      <p className={styles.text}>Your last photos are still saved on this device.</p>
      <div className={styles.actions}>
        <Button variant="primary" size="sm" disabled={disabled} onClick={onRestore}>
          <History aria-hidden="true" />
          {count === 1 ? 'Restore your last photo' : `Restore your last ${count} photos`}
        </Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  )
}
