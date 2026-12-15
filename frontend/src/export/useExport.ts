import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch } from 'react'
import { trackEvent } from '../api/client'
import type { EditorAction } from '../editor/reducer'
import { CAPTION_FONT } from '../render/captionFont'
import type { Photo, Settings } from '../types'
import { exportFilename, triggerDownload } from './download'
import type { ExportResult } from './exportVideo'
import { videoFingerprint } from './fingerprint'

export const MSG_READY = 'Your video is ready.'
export const MSG_FALLBACK = 'For the best MP4, open this page in Chrome or Safari.'
export const MSG_4K_RETRY = '4K was not possible on this device, made an HD video instead.'
export const MSG_ERROR = 'Something went wrong while making your video. Please try again.'
export const MSG_CANCELLED = 'Video export cancelled.'

interface Options {
  photos: Photo[]
  settings: Settings
  dispatch: Dispatch<EditorAction>
  announce(text: string): void
}

type Cached = { fingerprint: string; blob: Blob; filename: string; file?: File | null }

function isAbort(err: unknown): boolean {
  return err instanceof DOMException ? err.name === 'AbortError' : (err as { name?: string })?.name === 'AbortError'
}

/**
 * Export orchestration: progress, cancel, 4K-to-HD retry, and an instant
 * re-download while nothing that affects the pixels has changed.
 */
export function useExport({ photos, settings, dispatch, announce }: Options): {
  /** 0..1 while exporting, null otherwise. */
  progress: number | null
  hasCached(): boolean
  /** The finished video as a File, if it is current and the system share sheet accepts it. */
  shareableFile(): File | null
  start(): Promise<void>
  cancel(): void
} {
  const [progress, setProgress] = useState<number | null>(null)
  const controller = useRef<AbortController | null>(null)
  const cache = useRef<Cached | null>(null)
  const inputs = useRef({ photos, settings })
  inputs.current = { photos, settings }

  useEffect(() => () => controller.current?.abort(), [])

  const hasCached = useCallback(() => {
    const { photos: ph, settings: st } = inputs.current
    return cache.current?.fingerprint === videoFingerprint(ph, st)
  }, [])

  const shareableFile = useCallback((): File | null => {
    const c = cache.current
    if (!c || !hasCached()) return null
    if (c.file === undefined) {
      let file: File | null = null
      try {
        const candidate = new File([c.blob], c.filename, { type: c.blob.type || 'video/mp4' })
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [candidate] })) file = candidate
      } catch {
        file = null
      }
      c.file = file
    }
    return c.file
  }, [hasCached])

  const start = useCallback(async () => {
    if (controller.current) return
    const { photos: ph, settings: st } = inputs.current
    const fingerprint = videoFingerprint(ph, st)
    if (cache.current?.fingerprint === fingerprint) {
      triggerDownload(cache.current.blob, cache.current.filename)
      announce(MSG_READY)
      return
    }

    const ctrl = new AbortController()
    controller.current = ctrl
    dispatch({ type: 'setExporting', value: true })
    setProgress(0)
    let lastPct = 0
    const onProgress = (p: number) => {
      const pct = Math.floor(Math.min(1, Math.max(0, p)) * 100)
      if (pct !== lastPct) {
        lastPct = pct
        setProgress(pct / 100)
      }
    }
    // The encoder (mediabunny) is a separate chunk, loaded on first export.
    const run = async (s: Settings) => {
      const { exportVideo } = await import('./exportVideo')
      return exportVideo({ photos: ph, settings: s, fontFamily: CAPTION_FONT, onProgress, signal: ctrl.signal })
    }

    try {
      let used = st
      let result: ExportResult
      let retried = false
      try {
        result = await run(st)
      } catch (err) {
        if (isAbort(err) || ctrl.signal.aborted || st.quality !== '4k') throw err
        used = { ...st, quality: 'hd' }
        retried = true
        lastPct = 0
        setProgress(0)
        result = await run(used)
      }
      // The encoder may itself drop 4K to HD on this device: name and announce what was made.
      if (result.quality !== used.quality) {
        used = { ...used, quality: result.quality }
        retried = true
      }
      const filename = exportFilename(used, result.ext)
      triggerDownload(result.blob, filename)
      trackEvent('video_created', { photos: ph.length, format: used.format })
      cache.current = { fingerprint, blob: result.blob, filename }
      announce(result.usedFallback ? MSG_FALLBACK : retried ? MSG_4K_RETRY : MSG_READY)
    } catch (err) {
      announce(isAbort(err) || ctrl.signal.aborted ? MSG_CANCELLED : MSG_ERROR)
    } finally {
      controller.current = null
      setProgress(null)
      dispatch({ type: 'setExporting', value: false })
    }
  }, [dispatch, announce])

  const cancel = useCallback(() => controller.current?.abort(), [])

  return { progress, hasCached, shareableFile, start, cancel }
}
