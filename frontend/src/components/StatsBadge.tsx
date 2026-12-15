import { useEffect, useState, type ReactNode } from 'react'
import { getStats } from '../api/client'
import styles from './StatsBadge.module.css'

const MIN_VISIBLE = 100

export interface StatsBadgeProps {
  /** Rendered just before the badge, and only when the badge itself shows (e.g. a separator). */
  before?: ReactNode
}

export function StatsBadge({ before }: StatsBadgeProps = {}) {
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    void getStats().then((stats) => {
      if (active && stats && stats.videosCreated >= MIN_VISIBLE) setCount(stats.videosCreated)
    })
    return () => {
      active = false
    }
  }, [])

  if (count === null) return null
  return (
    <>
      {before}
      <span className={`${styles.badge} glass`}>{new Intl.NumberFormat().format(count)} piles made</span>
    </>
  )
}
