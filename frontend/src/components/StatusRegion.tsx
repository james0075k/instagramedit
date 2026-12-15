import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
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

  const visible = message !== null && shownId === message.id

  return (
    <div role="status" aria-live="polite" className={styles.region}>
      <AnimatePresence>
        {visible && message && (
          <motion.p
            key={message.id}
            className={`${styles.toast} glass-strong`}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {message.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
