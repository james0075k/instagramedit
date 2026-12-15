import type { ReactNode } from 'react'
import styles from './Sidebar.module.css'

export interface SidebarProps {
  className?: string
  children?: ReactNode
}

/** The editing panels (photos, timing). */
export function Sidebar({ className, children }: SidebarProps) {
  return (
    <aside className={[styles.sidebar, className].filter(Boolean).join(' ')} aria-label="Photos and settings">
      {children}
    </aside>
  )
}
