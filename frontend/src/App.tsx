import { AnimatePresence, LazyMotion, MotionConfig, m, type FeatureBundle } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { trackEvent } from './api/client'
import { AmbientBackground } from './components/AmbientBackground'
import { DropOverlay } from './components/DropOverlay'
import { DurationControl } from './components/DurationControl'
import { ExportProgress } from './components/ExportProgress'
import { FormatPicker } from './components/FormatPicker'
import { Panel } from './components/Panel'
import { PhotosPanel } from './components/PhotosPanel'
import { PhoneDock } from './components/PhoneDock'
import { PlaybackBar } from './components/PlaybackBar'
import { RestoreBanner } from './components/RestoreBanner'
import { Hero } from './components/Hero'
import { Sidebar } from './components/Sidebar'
import { Stage } from './components/Stage'
import { StatusRegion, type StatusMessage } from './components/StatusRegion'
import { TextInputs } from './components/TextInputs'
import { TopBar } from './components/TopBar'
import { revealGroup, revealItem } from './components/reveal'
import { MAX_PHOTOS, MAX_VIDEOS, MIN_PHOTOS } from './config/site'
import { useEditor } from './editor/useEditor'
import { useCan4k } from './export/useCan4k'
import { useExport } from './export/useExport'
import { whenIdle } from './photos/idle'
import { GateBoundary } from './gate/GateBoundary'
import { MotionAvailableContext } from './components/motionAvailability'
import { useFollowGate } from './gate/useFollowGate'
import { useMediaQuery } from './hooks/useMediaQuery'
import { loadPhotos } from './photos/load'
import { useSamples } from './photos/useSamples'
import { rejectionMessage, validateFiles } from './photos/validate'
import { loadSession } from './session/sessionStore'
import { useSavedSession } from './session/useSavedSession'
import { usePlayback } from './playback/usePlayback'
import { itemHolds, photoSettledAtMs, totalDurationMs } from './render/timeline'
import type { CaptionKey } from './render/renderer'
import type { MediaMode, Settings } from './types'
import type { Landing, Photo } from './types'
import styles from './App.module.css'

const NO_PHOTOS: Photo[] = []

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const importGate = () => import('./gate/FollowGateModal').then((mod) => ({ default: mod.FollowGateModal }))
let gateLoad: ReturnType<typeof importGate> | undefined
/** Loads the follow gate chunk, retrying once; a failed load is forgotten so the next click can try again. */
const loadGate = () =>
  (gateLoad ??= importGate()
    .catch(() => importGate())
    .catch((error: unknown) => {
      gateLoad = undefined
      throw error
    }))
const FollowGateModal = lazy(loadGate)
const GATE_ERROR = 'Could not open the download step. Please check your connection and try again.'

const FEATURES_TIMEOUT_MS = 8000
const NO_FEATURES = {} as unknown as FeatureBundle

export default function App() {
  const rawSamples = useSamples()
  const [samplesDropped, setSamplesDropped] = useState(false)
  const samples = samplesDropped && rawSamples ? [] : rawSamples
  // If the animation engine cannot load (offline, stale chunk), the reveal is skipped so the UI is never left hidden.
  const [motionOff, setMotionOff] = useState(false)
  const loadMotionFeatures = useCallback(
    () =>
      Promise.race([
        whenIdle(1000).then(() => import('./motionFeatures').then((mod) => mod.default)),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), FEATURES_TIMEOUT_MS)),
      ]).catch(() => {
        setMotionOff(true)
        return NO_FEATURES
      }),
    [],
  )
  const [gatePending, setGatePending] = useState(false)
  const [state, dispatch] = useEditor(NO_PHOTOS)
  const { photos, settings, selectedId, exporting } = state
  const n = photos.length
  const holds = useMemo(() => itemHolds(photos, settings.durationScale), [photos, settings.durationScale])
  const totalMs = totalDurationMs(holds, settings.durationScale)
  const onlySamples = n > 0 && photos.every((p) => p.sample)
  const mode = settings.mode
  const video = mode === 'video'
  const noun = video ? { one: 'video', many: 'videos' } : { one: 'photo', many: 'photos' }
  const count = (k: number) => `${k} ${k === 1 ? noun.one : noun.many}`
  // Until the user touches anything, the samples loop so the landing page always shows the effect.
  const [interacted, setInteracted] = useState(false)
  const [captionLine, setCaptionLine] = useState<CaptionKey>('left')
  const playback = usePlayback(totalMs, {
    autoplay: samples !== null && onlySamples,
    loop: onlySamples && !interacted && !reducedMotion(),
  })
  const phone = useMediaQuery('(max-width: 640px)')
  const { pause, seek, play } = playback

  const [status, setStatus] = useState<StatusMessage | null>(null)
  const announce = useCallback((text: string) => setStatus((s) => ({ id: (s?.id ?? 0) + 1, text })), [])
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null)
  const onImportProgress = useCallback((done: number, total: number) => setImportProgress({ done, total }), [])
  const [gateOpen, setGateOpen] = useState(false)
  const [gateSeen, setGateSeen] = useState(false)
  if (gateOpen && !gateSeen) setGateSeen(true)
  const { unlocked } = useFollowGate()
  const exp = useExport({ photos, settings, dispatch, announce })
  // While the list on screen is empty, the other mode's list stays the saved one, under its own mode.
  const otherHasUserItems = state.stash.some((p) => !p.sample)
  const keepOther = !photos.some((p) => !p.sample) && otherHasUserItems
  const savedSettings = useMemo(
    () => (keepOther ? { ...settings, mode: settings.mode === 'video' ? 'photo' : 'video' } as Settings : settings),
    [keepOther, settings],
  )
  const session = useSavedSession(keepOther ? state.stash : photos, savedSettings)
  const topDownloadRef = useRef<HTMLButtonElement>(null)
  const dockDownloadRef = useRef<HTMLButtonElement>(null)
  const sharing = useRef(false)

  // Nothing plays while a video is being made.
  useEffect(() => {
    if (exporting) pause()
  }, [exporting, pause])

  // When the export card closes, focus goes back to the Download button.
  const exportOpen = exp.progress !== null
  const wasExportOpen = useRef(false)
  useEffect(() => {
    if (wasExportOpen.current && !exportOpen) (phone ? dockDownloadRef : topDownloadRef).current?.focus()
    wasExportOpen.current = exportOpen
  }, [exportOpen, phone])

  // Samples arrive once; they never overwrite photos the user already added.
  useEffect(() => {
    if (!rawSamples || rawSamples.length === 0) return
    if (state.photos.length === 0) {
      dispatch({ type: 'resetSamples', photos: rawSamples })
    } else {
      // The user got there first: the late samples are never shown, so free their bitmaps.
      rawSamples.forEach((p) => p.preview.close())
      setSamplesDropped(true)
    }
    // Only when the samples arrive.
  }, [rawSamples])

  const can4k = useCan4k(settings.format, settings.quality, dispatch)

  const selectedIndex = photos.findIndex((p) => p.id === selectedId)
  const highlightIndex = selectedIndex >= 0 && selectedIndex < n - 1 ? selectedIndex : undefined

  // Selecting a photo shows the moment it has settled inside the next one.
  useEffect(() => {
    if (selectedIndex < 0) return
    pause()
    seek(photoSettledAtMs(Math.min(selectedIndex + 1, n - 1), holds, settings.durationScale))
    // holds follows photos and the scale, which are already covered here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selectedIndex, n, settings.durationScale, pause, seek])

  async function addFiles(files: File[]) {
    if (exporting || importing) return
    const existing = onlySamples ? 0 : n
    const { accepted, rejected } = validateFiles(files, existing, mode)
    if (accepted.length === 0) {
      announce(rejectionMessage(rejected, mode) ?? `No ${noun.many} were added.`)
      return
    }
    setImporting(true)
    setImportProgress({ done: 0, total: accepted.length })
    announce(`Adding ${count(accepted.length)}...`)
    try {
      const loaded = await loadPhotos(accepted, existing, onImportProgress)
      if (loaded.photos.length > 0) {
        dispatch({ type: 'add', photos: loaded.photos })
        // No selection after an import, so the selection effect cannot pause the replay below.
        dispatch({ type: 'select', id: null })
        trackEvent('upload', { photos: loaded.photos.length })
        seek(0)
        if (!reducedMotion()) play()
      }
      const count = loaded.photos.length
      const countOf = (k: number) => `${k} ${k === 1 ? noun.one : noun.many}`
      const added = count > 0 ? `${countOf(count)} added.` : ''
      announce([added, rejectionMessage([...rejected, ...loaded.rejected], mode)].filter(Boolean).join(' '))
    } finally {
      setImporting(false)
      setImportProgress(null)
    }
  }

  async function restoreSession() {
    const info = session.saved
    if (!info || exporting || importing) return
    setImporting(true)
    setImportProgress({ done: 0, total: info.count })
    announce(`Restoring ${info.count} ${info.count === 1 ? 'photo' : 'photos'}...`)
    try {
      // The photo blobs are read only now, when the user asks for them.
      const s = await loadSession()
      const files = s ? s.entries.map((e) => e.file) : []
      const loaded = s ? await loadPhotos(files, 0, onImportProgress) : { photos: [], rejected: [] }
      // Each photo keeps its stored id, so the next save does not write it again.
      const restored = loaded.photos.map((p) => {
        const entry = s?.entries.find((e) => e.file === p.file)
        return entry ? { ...p, id: entry.key, landing: entry.landing } : p
      })
      if (s && restored.length > 0) {
        // The saved items decide the mode: a session is all photos or all videos.
        dispatch({ type: 'setMode', mode: restored[0].clip ? 'video' : 'photo' })
        dispatch({ type: 'add', photos: restored })
        dispatch({ type: 'select', id: null })
        // While the 4K check is still running, 4K stays selected; the check drops it to HD if needed.
        const quality = s.settings.quality === '4k' && can4k === false ? 'hd' : s.settings.quality
        dispatch({ type: 'setSettings', patch: { ...s.settings, quality } })
        seek(0)
        if (!reducedMotion()) play()
        announce(`${restored.length} ${restored.length === 1 ? 'photo' : 'photos'} restored.`)
      } else {
        session.forget()
        announce('Your saved photos could not be opened.')
      }
    } finally {
      setImporting(false)
      setImportProgress(null)
    }
  }

  async function replaceFile(file: File) {
    const target = photos[selectedIndex]
    if (!target || exporting || importing) return
    const { accepted, rejected } = validateFiles([file], 0, mode)
    if (accepted.length === 0) {
      announce(rejectionMessage(rejected, mode) ?? '')
      return
    }
    setImporting(true)
    try {
      const loaded = await loadPhotos(accepted, selectedIndex)
      if (loaded.photos[0]) {
        dispatch({ type: 'replace', id: target.id, photo: loaded.photos[0] })
        announce(video ? 'Video replaced.' : 'Photo replaced.')
      } else {
        announce(rejectionMessage(loaded.rejected, mode) ?? '')
      }
    } finally {
      setImporting(false)
    }
  }

  function removeSelected() {
    if (selectedIndex < 0) return
    const rest = photos.filter((_, i) => i !== selectedIndex)
    dispatch({ type: 'remove', id: photos[selectedIndex].id })
    const next = rest[Math.min(selectedIndex, rest.length - 1)]
    if (next) dispatch({ type: 'select', id: next.id })
    announce('Photo removed.')
  }

  function dragLanding(landing: Landing) {
    if (highlightIndex === undefined || exporting) return
    setInteracted(true)
    dispatch({ type: 'setLanding', id: photos[highlightIndex].id, landing })
    if (playback.playing) {
      pause()
      seek(photoSettledAtMs(highlightIndex + 1, holds, settings.durationScale))
    }
  }

  function switchMode(next: MediaMode) {
    if (exporting || importing || next === mode) return
    setInteracted(true)
    pause()
    dispatch({ type: 'setMode', mode: next })
    seek(0)
    announce(next === 'video' ? 'Videos. Each one plays in full, then shrinks into the next.' : 'Photos.')
  }

  function download() {
    if (n < MIN_PHOTOS || exporting || importing) return
    if (unlocked || exp.hasCached()) {
      pause()
      void exp.start()
    } else {
      if (gatePending) return
      setGatePending(true)
      // Open the gate only once its chunk is in hand, so a failed load never leaves a dead modal.
      loadGate().then(
        () => {
          setGatePending(false)
          setGateOpen(true)
        },
        () => {
          setGatePending(false)
          announce(GATE_ERROR)
        },
      )
    }
  }

  const hint =
    highlightIndex !== undefined
      ? `Drag the highlighted ${noun.one}, or use the Horizontal and Vertical sliders, to choose where it lands.`
      : selectedIndex >= 0
        ? `This is the final ${noun.one}.`
        : n === 1
          ? `Add at least one more ${noun.one} to make a video.`
          : n > 1
            ? `Select a ${noun.one} to choose where it lands in the next one.`
            : video
              ? `Upload 2 to ${MAX_VIDEOS} videos. Each one plays in full, then shrinks into the next.`
              : ''

  const locked = exporting || importing

  // Phones: the finished video can go to the share sheet (iOS offers Save Video there).
  const shareFile = phone && !exporting ? exp.shareableFile() : null
  async function share(file: File) {
    // A second tap while the share sheet is opening is ignored.
    if (sharing.current) return
    sharing.current = true
    try {
      await navigator.share({ files: [file] })
    } catch (err) {
      // AbortError: the user closed the share sheet.
      if ((err as { name?: string })?.name !== 'AbortError') announce('Sharing is not available. Use Download instead.')
    } finally {
      sharing.current = false
    }
  }
  const downloadDisabled = n < MIN_PHOTOS || locked

  const playbackBar = (
    <PlaybackBar
      playing={playback.playing}
      totalMs={totalMs}
      clock={playback.clock}
      disabled={n === 0 || exporting}
      onToggle={() => {
        setInteracted(true)
        playback.toggle()
      }}
      onSeek={(ms) => {
        setInteracted(true)
        seek(ms)
      }}
    />
  )

  return (
    <MotionAvailableContext.Provider value={!motionOff}>
    <LazyMotion features={loadMotionFeatures}>
    <MotionConfig reducedMotion="user">
      <AmbientBackground />
      <TopBar
        onDownload={download}
        downloadDisabled={downloadDisabled}
        downloadBusy={gatePending}
        downloadLabel="Download video"
        showDownload={!phone}
        downloadRef={topDownloadRef}
      />
      {session.saved && (
        <RestoreBanner
          count={Math.min(session.saved.count, session.saved.settings?.mode === 'video' ? MAX_VIDEOS : MAX_PHOTOS)}
          kind={session.saved.settings?.mode === 'video' ? 'videos' : 'photos'}
          disabled={locked}
          onRestore={() => void restoreSession()}
          onDismiss={session.forget}
        />
      )}
      <m.div
        key={motionOff ? 'static' : 'reveal'}
        className={styles.layout}
        variants={revealGroup}
        initial={motionOff ? false : 'hidden'}
        animate="show"
      >
        <Hero className={styles.hero} />
        <Stage
          ready={samples !== null || n > 0}
          photos={photos}
          settings={settings}
          onCaptionDrag={exporting ? undefined : (key, pos) => {
            setInteracted(true)
            setCaptionLine(key)
            dispatch({ type: 'setSettings', patch: key === 'left' ? { textLeftPos: pos } : { textRightPos: pos } })
          }}
          timeMs={playback.timeMs}
          totalMs={totalMs}
          clock={playback.clock}
          playing={playback.playing}
          highlightIndex={highlightIndex}
          hint={hint}
          onLandingDrag={exporting ? undefined : dragLanding}
          controls={phone ? undefined : <m.div variants={revealItem}>{playbackBar}</m.div>}
          className={styles.stage}
        >
          <Panel title="Video" className={styles.settings}>
            <FormatPicker
              format={settings.format}
              quality={settings.quality}
              can4k={can4k}
              disabled={exporting}
              onFormat={(format) => dispatch({ type: 'setSettings', patch: { format } })}
              onQuality={(quality) => dispatch({ type: 'setSettings', patch: { quality } })}
            />
            <TextInputs
              settings={settings}
              disabled={exporting}
              onChange={(patch) => {
                setInteracted(true)
                dispatch({ type: 'setSettings', patch })
              }}
              onMessage={announce}
              line={captionLine}
              onLine={setCaptionLine}
            />
          </Panel>
        </Stage>
        <Sidebar className={styles.panels}>
          <PhotosPanel
            photos={photos}
            selectedId={selectedId}
            disabled={exporting}
            busy={importing}
            progress={importProgress}
            canResetSamples={!video && !!samples && samples.length > 0 && !onlySamples}
            mode={mode}
            onMode={switchMode}
            onFiles={(files) => void addFiles(files)}
            onReplaceFile={(file) => void replaceFile(file)}
            onSelect={(id) => {
              setInteracted(true)
              dispatch({ type: 'select', id })
            }}
            onReorder={(from, to) => dispatch({ type: 'reorder', from, to })}
            onMove={(delta) => selectedId && dispatch({ type: 'move', id: selectedId, delta })}
            onRemove={removeSelected}
            landing={highlightIndex !== undefined ? photos[highlightIndex].landing : null}
            onLanding={dragLanding}
            onResetSamples={() => {
              if (!samples) return
              dispatch({ type: 'resetSamples', photos: samples })
              session.forget()
              announce('Back to sample photos.')
            }}
          />
          <Panel title="Timing">
            <DurationControl
              scale={settings.durationScale}
              totalMs={totalMs}
              disabled={exporting}
              onChange={(durationScale) => dispatch({ type: 'setSettings', patch: { durationScale } })}
            />
          </Panel>
        </Sidebar>
      </m.div>
      {/* Fixed overlays render at the end of <body>: inside #root (an isolated stacking context) the page
          content after it would paint over them once the page is scrolled. */}
      {createPortal(
        <>
      {phone && (
        <PhoneDock
          downloadDisabled={downloadDisabled}
          downloadBusy={gatePending}
          onDownload={download}
          downloadRef={dockDownloadRef}
          onShare={shareFile ? () => void share(shareFile) : undefined}
        >
          {playbackBar}
        </PhoneDock>
      )}
      <StatusRegion message={status} />
      <DropOverlay disabled={locked || gateOpen} onFiles={(files) => void addFiles(files)} />
      <AnimatePresence>
        {exp.progress !== null && <ExportProgress key="export" progress={exp.progress} onCancel={exp.cancel} />}
      </AnimatePresence>
        </>,
        document.body,
      )}
      {gateSeen && (
      <GateBoundary onError={() => { setGateOpen(false); setGateSeen(false); announce(GATE_ERROR) }}>
      <Suspense fallback={null}>
      <FollowGateModal
        open={gateOpen}
        onClose={() => setGateOpen(false)}
        onDownload={() => {
          if (importing || exporting) return
          setGateOpen(false)
          pause()
          void exp.start()
        }}
      />
      </Suspense>
      </GateBoundary>
      )}
    </MotionConfig>
    </LazyMotion>
    </MotionAvailableContext.Provider>
  )
}
