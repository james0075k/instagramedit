import { useCallback, useEffect, useRef, useState } from 'react'
import type { Photo, Settings } from '../types'
import { clearSession, peekSession, saveSession, type SessionInfo } from './sessionStore'

const SAVE_DELAY_MS = 600

/**
 * Keeps an on-device copy of the user's photos, order, landings and settings,
 * and offers the last copy back on load (phones may discard the tab while the
 * user is on Instagram). Sample photos are never saved.
 */
export function useSavedSession(photos: Photo[], settings: Settings): {
  /** A session from an earlier visit that can be restored (count and settings only), or null. */
  saved: SessionInfo | null
  /** Hides the offer and deletes the saved copy. */
  forget(): void
} {
  const [saved, setSaved] = useState<SessionInfo | null>(null)
  const userPhotos = photos.filter((p): p is Photo & { file: File } => !p.sample && p.file !== null)
  const hasUserPhotos = userPhotos.length > 0
  const hasUserPhotosRef = useRef(hasUserPhotos)
  hasUserPhotosRef.current = hasUserPhotos
  /** True once something from this visit has been written. */
  const persisted = useRef(false)
  const pending = useRef<(() => void) | null>(null)

  useEffect(() => {
    let active = true
    void peekSession().then((s) => {
      // Photos the user added in the meantime win over the old session.
      if (active && s && !hasUserPhotosRef.current) setSaved(s)
    })
    return () => {
      active = false
    }
  }, [])

  // New photos replace the old session, so its offer goes away.
  if (hasUserPhotos && saved !== null) setSaved(null)

  useEffect(() => {
    if (!hasUserPhotos) {
      pending.current = null
      if (persisted.current) {
        persisted.current = false
        void clearSession()
      }
      return
    }
    const snapshot = userPhotos.map((p) => ({ id: p.id, file: p.file, landing: p.landing }))
    const write = () => {
      pending.current = null
      persisted.current = true
      void saveSession(snapshot, settings)
    }
    pending.current = write
    const timer = window.setTimeout(write, SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
    // userPhotos is derived from photos.
  }, [photos, settings, hasUserPhotos])

  // Write at once when the tab is hidden: it may be discarded before the timer fires.
  useEffect(() => {
    const flush = () => pending.current?.()
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
    }
  }, [])

  const forget = useCallback(() => {
    setSaved(null)
    persisted.current = false
    void clearSession()
  }, [])

  return { saved, forget }
}
