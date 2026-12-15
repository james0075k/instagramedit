import { useEffect, useRef, useState } from 'react'
import type { Photo } from '../types'
import { whenIdle } from './idle'
import { createSamplePhotos } from './samples'

/**
 * Creates the sample set once per mount (null until ready, [] if the browser
 * cannot paint them). The ref survives StrictMode's double effect, so only
 * one set of bitmaps is ever created.
 */
export function useSamples(): Photo[] | null {
  const [samples, setSamples] = useState<Photo[] | null>(null)
  const pending = useRef<Promise<Photo[]> | null>(null)
  const mounts = useRef(0)
  useEffect(() => {
    let active = true
    mounts.current++
    pending.current ??= whenIdle(3000).then(() => createSamplePhotos()).catch(() => [])
    void pending.current.then((s) => {
      if (active) setSamples(s)
    })
    return () => {
      active = false
      mounts.current--
      // Free the bitmaps on a real unmount (StrictMode's simulated one re-mounts immediately).
      setTimeout(() => {
        if (mounts.current === 0) void pending.current?.then((all) => all.forEach((p) => p.preview.close()))
      }, 0)
    }
  }, [])
  return samples
}
