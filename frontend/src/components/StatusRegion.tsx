import { AnimatePresence, m } from 'motion/react'
import { useEffect, useState } from 'react'
import { useMotionExit, useMotionInitial } from './motionAvailability'
import styles from './StatusRegion.module.css'

export interface StatusMessage {
  id: number
  text: string
}

export interface StatusRegionProps {
  message: StatusMessage | null
}

const VISIBLE_MS = 6000

/** Polite live region. Each new message id is a new node, so repeats are announced too. */
export function StatusRegion({ message }: StatusRegionProps) {
  const [shownId, setShownId] = useState<number | null>(null)

  useEffect(() => {
    if (!message) return
    setShownId(message.id)
    const timer = setTimeout(() => setShownId(null), VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [message])

  const initial = useMotionInitial({ opacity: 0, y: 12, scale: 0.98 })
  const exit = useMotionExit({ opacity: 0, y: 8 })
  const visible = message !== null && shownId === message.id

  return (
    <div role="status" aria-live="polite" className={styles.region}>
      <AnimatePresence>
        {visible && message && (
          <m.p
            key={message.id}
            className={`${styles.toast} glass-strong`}
            initial={initial}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={exit}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {message.text}
          </m.p>
        )}
      </AnimatePresence>
    </div>
  )
}
