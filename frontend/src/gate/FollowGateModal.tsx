import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { m, useReducedMotion } from 'motion/react'
import { trackEvent } from '../api/client'
import { useMotionInitial } from '../components/motionAvailability'
import { Button } from '../components/Button'
import { InstagramIcon } from '../components/InstagramIcon'
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from '../config/site'
import { useFollowGate } from './useFollowGate'
import styles from './FollowGateModal.module.css'

export interface FollowGateModalProps {
  open: boolean
  onClose(): void
  onDownload(): void
}

const FOCUSABLE = 'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function FollowGateModal({ open, onClose, onDownload }: FollowGateModalProps) {
  const { unlocked, markFollowed } = useFollowGate()
  const reduceMotion = useReducedMotion()
  const cardRef = useRef<HTMLDivElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    linkRef.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !cardRef.current) return
      const items = Array.from(cardRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !cardRef.current.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !cardRef.current.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
      previous?.focus()
    }
  }, [open])

  const initial = useMotionInitial(reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 })

  if (!open) return null

  function handleFollow() {
    // No preventDefault: the link opens Instagram normally.
    markFollowed()
    trackEvent('follow_click')
  }

  const animate = reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }

  return createPortal(
    <div
      className={styles.backdrop}
      data-testid="follow-gate-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <m.div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-gate-title"
        className={`${styles.card} glass-strong`}
        initial={initial}
        animate={animate}
        transition={reduceMotion ? { duration: 0.15 } : { type: 'spring', stiffness: 380, damping: 28 }}
      >
        <h2 id="follow-gate-title" className={styles.title}>
          One last step
        </h2>
        <p className={styles.text}>
          Follow @{INSTAGRAM_HANDLE} on Instagram to unlock your download. It takes a second and supports the person
          who built this tool. Then come back to this tab to download.
        </p>
        <div className={styles.actions}>
          <a
            ref={linkRef}
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.follow} ${unlocked ? styles.followed : ''}`}
            onClick={handleFollow}
          >
            <InstagramIcon />
            {unlocked ? 'Following - thank you' : `Follow @${INSTAGRAM_HANDLE} on Instagram`}
          </a>
          <Button variant="primary" size="lg" disabled={!unlocked} onClick={onDownload}>
            Download video
          </Button>
          {!unlocked && <p className={styles.hint}>Tap follow to unlock your download.</p>}
        </div>
      </m.div>
    </div>,
    document.body,
  )
}
