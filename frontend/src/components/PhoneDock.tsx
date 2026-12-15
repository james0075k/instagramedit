import { Download, Share } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { Button } from './Button'
import styles from './PhoneDock.module.css'

export interface PhoneDockProps {
  downloadDisabled: boolean
  downloadBusy?: boolean
  onDownload(): void
  downloadRef?: Ref<HTMLButtonElement>
  /** Set when the finished video can go to the system share sheet (iOS: Save Video). */
  onShare?: () => void
  /** The playback controls. */
  children: ReactNode
}

/** Phones only: a fixed glass dock at the bottom with playback and Download, clear of the home indicator. */
export function PhoneDock({ downloadDisabled, downloadBusy, onDownload, downloadRef, onShare, children }: PhoneDockProps) {
  return (
    <div className={`${styles.dock} glass-strong`} role="region" aria-label="Playback and download">
      {onShare && (
        <Button variant="glass" className={styles.share} onClick={onShare}>
          <Share aria-hidden="true" />
          Save or share
        </Button>
      )}
      <div className={styles.playback}>{children}</div>
      <Button
        ref={downloadRef}
        variant="primary"
        className={styles.download}
        disabled={downloadDisabled}
        aria-busy={downloadBusy || undefined}
        onClick={onDownload}
      >
        <Download aria-hidden="true" />
        Download
      </Button>
    </div>
  )
}
