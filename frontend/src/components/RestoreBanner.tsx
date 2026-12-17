import { History } from 'lucide-react'
import { Button } from './Button'
import styles from './RestoreBanner.module.css'

export interface RestoreBannerProps {
  count: number
  /** What was saved: photos (default) or videos. */
  kind?: 'photos' | 'videos'
  disabled: boolean
  onRestore(): void
  onDismiss(): void
}

/** Offers the photos saved on this device from an earlier visit (for example after a phone discarded the tab). */
export function RestoreBanner({ count, kind = 'photos', disabled, onRestore, onDismiss }: RestoreBannerProps) {
  const one = kind === 'videos' ? 'video' : 'photo'
  return (
    <div className={`${styles.banner} glass`} role="region" aria-label={`Restore your last ${kind}`}>
      <p className={styles.text}>Your last {kind} are still saved on this device.</p>
      <div className={styles.actions}>
        <Button variant="primary" size="sm" disabled={disabled} onClick={onRestore}>
          <History aria-hidden="true" />
          {count === 1 ? `Restore your last ${one}` : `Restore your last ${count} ${kind}`}
        </Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  )
}
