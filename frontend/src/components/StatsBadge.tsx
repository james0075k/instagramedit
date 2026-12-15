import { useEffect, useState } from 'react'
import { getStats } from '../api/client'
import styles from './StatsBadge.module.css'

const MIN_VISIBLE = 100

export function StatsBadge() {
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
  return <p className={`${styles.badge} glass`}>{new Intl.NumberFormat().format(count)} piles made</p>
}
