import { ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { INSTAGRAM_URL } from '../config/site'
import { InstagramIcon } from './InstagramIcon'
import { StatsBadge } from './StatsBadge'
import styles from './Sidebar.module.css'

export interface SidebarProps {
  children?: ReactNode
}

/** Hero (the page's only h1) followed by the editing panels. */
export function Sidebar({ children }: SidebarProps) {
  return (
    <aside className={styles.sidebar} aria-label="Photos and settings">
      <div className={styles.hero}>
        <h1 className={styles.title}>
          Instagram Photo <em>Pile Up</em> Trend
        </h1>
        <p className={styles.subtitle}>
          Each photo shrinks into the next until your whole story sits in one frame. Add your photos, pick where each
          one lands, then download a sharp MP4.
        </p>
        <p className={styles.byline}>
          <a className={styles.credit} href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
            <InstagramIcon />
            Made by James
          </a>
          {/* The separator renders only together with the badge it separates. */}
          <StatsBadge before={<span className={styles.dot} aria-hidden="true" data-separator="" />} />
        </p>
        <p className={styles.privacy}>
          <ShieldCheck aria-hidden="true" />
          Your photos never leave your device.
        </p>
      </div>
      {children}
    </aside>
  )
}
