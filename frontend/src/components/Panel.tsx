import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { revealItem } from './reveal'
import styles from './Panel.module.css'

export interface PanelProps {
  title?: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/** A glass card that takes part in the load-in stagger. */
export function Panel({ title, aside, className, children }: PanelProps) {
  return (
    <m.section variants={revealItem} className={[styles.panel, 'glass', className].filter(Boolean).join(' ')}>
      {(title || aside) && (
        <div className={styles.head}>
          {title && <h2 className={styles.title}>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </m.section>
  )
}
