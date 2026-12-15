import { useEffect, useRef, useState } from 'react'
import type { Dispatch } from 'react'
import type { EditorAction } from '../editor/reducer'
import type { Format, Quality } from '../types'

const PROBE_DELAY_MS = 2500

/**
 * Whether this device can encode 4K for `format`, checked on mount and when the
 * format changes (null until the first answer). Falls back to HD if 4K is selected but unavailable.
 */
export function useCan4k(format: Format, quality: Quality, dispatch: Dispatch<EditorAction>): boolean | null {
  // null until the first probe answers; a format change keeps the last answer until the new one arrives.
  const [can4k, setCan4k] = useState<boolean | null>(null)
  const qualityRef = useRef(quality)
  qualityRef.current = quality
  useEffect(() => {
    let active = true
    // Loads the encoder chunk well after first paint (not in the main bundle, and not competing with startup).
    const timer = window.setTimeout(() => {
      void import('./exportVideo')
        .then((m) => m.canExportQuality('4k', format))
        .catch(() => false)
        .then((ok) => {
          if (!active) return
          setCan4k(ok)
          if (!ok && qualityRef.current === '4k') dispatch({ type: 'setSettings', patch: { quality: 'hd' } })
        })
    }, PROBE_DELAY_MS)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [format, dispatch])
  return can4k
}
