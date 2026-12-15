import { Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import styles from './PhoneDock.module.css'

export interface PhoneDockProps {
  downloadDisabled: boolean
  downloadBusy?: boolean
  onDownload(): void
  /** The playback controls. */
  children: ReactNode
}

/** Phones only: a fixed glass dock at the bottom with playback and Download, clear of the home indicator. */
export function PhoneDock({ downloadDisabled, downloadBusy, onDownload, children }: PhoneDockProps) {
  return (
    <div className={`${styles.dock} glass-strong`} role="region" aria-label="Playback and download">
      <div className={styles.playback}>{children}</div>
      <Button variant="primary" className={styles.download} disabled={downloadDisabled} aria-busy={downloadBusy || undefined} onClick={onDownload}>
        <Download aria-hidden="true" />
        Download
      </Button>
    </div>
  )
}
