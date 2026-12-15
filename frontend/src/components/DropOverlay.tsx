import { AnimatePresence, motion } from 'motion/react'
import { ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import styles from './DropOverlay.module.css'

export interface DropOverlayProps {
  disabled: boolean
  onFiles(files: File[]): void
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

/** Page-wide drag and drop for photos (the stage included). Shows a glass overlay while files hover the page. */
export function DropOverlay({ disabled, onFiles }: DropOverlayProps) {
  const [active, setActive] = useState(false)
  const depth = useRef(0)
  const latest = useRef({ disabled, onFiles })
  latest.current = { disabled, onFiles }

  useEffect(() => {
    function onEnter(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current += 1
      if (!latest.current.disabled) setActive(true)
    }
    function onOver(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = latest.current.disabled ? 'none' : 'copy'
    }
    function onLeave(event: DragEvent) {
      if (!hasFiles(event)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setActive(false)
    }
    function onDrop(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current = 0
      setActive(false)
      const files = Array.from(event.dataTransfer?.files ?? [])
      if (files.length > 0 && !latest.current.disabled) latest.current.onFiles(files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          className={styles.overlay}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <motion.div
            className={`${styles.card} glass-strong`}
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
          >
            <ImagePlus />
            <p>Drop photos to add them</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
