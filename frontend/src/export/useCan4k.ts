import { useEffect, useRef, useState } from 'react'
import type { Dispatch } from 'react'
import type { EditorAction } from '../editor/reducer'
import type { Format, Quality } from '../types'

/**
 * Whether this device can encode 4K for `format`, checked on mount and when the
 * format changes. Falls back to HD if 4K is selected but unavailable.
 */
export function useCan4k(format: Format, quality: Quality, dispatch: Dispatch<EditorAction>): boolean {
  const [can4k, setCan4k] = useState(false)
  const qualityRef = useRef(quality)
  qualityRef.current = quality
  useEffect(() => {
    let active = true
    // Loads the encoder chunk after first paint, not in the main bundle.
    void import('./exportVideo')
      .then((m) => m.canExportQuality('4k', format))
      .catch(() => false)
      .then((ok) => {
        if (!active) return
        setCan4k(ok)
        if (!ok && qualityRef.current === '4k') dispatch({ type: 'setSettings', patch: { quality: 'hd' } })
      })
    return () => {
      active = false
    }
  }, [format, dispatch])
  return can4k
}
