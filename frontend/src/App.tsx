import { AnimatePresence, LazyMotion, MotionConfig, m, type FeatureBundle } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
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
import { Sidebar } from './components/Sidebar'
import { Stage } from './components/Stage'
import { StatusRegion, type StatusMessage } from './components/StatusRegion'
import { TextInputs } from './components/TextInputs'
import { TopBar } from './components/TopBar'
import { revealGroup, revealItem } from './components/reveal'
import { MIN_PHOTOS } from './config/site'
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
import { usePlayback } from './playback/usePlayback'
import { photoSettledAtMs, totalDurationMs } from './render/timeline'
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
  const totalMs = totalDurationMs(n, settings.durationScale)
  const onlySamples = n > 0 && photos.every((p) => p.sample)
  // Until the user touches anything, the samples loop so the landing page always shows the effect.
  const [interacted, setInteracted] = useState(false)
  const playback = usePlayback(totalMs, {
    autoplay: samples !== null && onlySamples,
    loop: onlySamples && !interacted && !reducedMotion(),
  })
  const phone = useMediaQuery('(max-width: 640px)')
  const { pause, seek, play } = playback

  const [status, setStatus] = useState<StatusMessage | null>(null)
  const announce = useCallback((text: string) => setStatus((s) => ({ id: (s?.id ?? 0) + 1, text })), [])
  const [importing, setImporting] = useState(false)
  const [gateOpen, setGateOpen] = useState(false)
  const [gateSeen, setGateSeen] = useState(false)
  if (gateOpen && !gateSeen) setGateSeen(true)
  const { unlocked } = useFollowGate()
  const exp = useExport({ photos, settings, dispatch, announce })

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
    seek(photoSettledAtMs(Math.min(selectedIndex + 1, n - 1), n, settings.durationScale))
  }, [selectedId, selectedIndex, n, settings.durationScale, pause, seek])

  async function addFiles(files: File[]) {
    if (exporting || importing) return
    const existing = onlySamples ? 0 : n
    const { accepted, rejected } = validateFiles(files, existing)
    if (accepted.length === 0) {
      announce(rejectionMessage(rejected) ?? 'No photos were added.')
      return
    }
    setImporting(true)
    try {
      const loaded = await loadPhotos(accepted, existing)
      if (loaded.photos.length > 0) {
        dispatch({ type: 'add', photos: loaded.photos })
        // No selection after an import, so the selection effect cannot pause the replay below.
        dispatch({ type: 'select', id: null })
        trackEvent('upload', { photos: loaded.photos.length })
        seek(0)
        if (!reducedMotion()) play()
      }
      const count = loaded.photos.length
      const added = count > 0 ? `${count} ${count === 1 ? 'photo' : 'photos'} added.` : ''
      announce([added, rejectionMessage([...rejected, ...loaded.rejected])].filter(Boolean).join(' '))
    } finally {
      setImporting(false)
    }
  }

  async function replaceFile(file: File) {
    const target = photos[selectedIndex]
    if (!target || exporting || importing) return
    const { accepted, rejected } = validateFiles([file], 0)
    if (accepted.length === 0) {
      announce(rejectionMessage(rejected) ?? '')
      return
    }
    setImporting(true)
    try {
      const loaded = await loadPhotos(accepted, selectedIndex)
      if (loaded.photos[0]) {
        dispatch({ type: 'replace', id: target.id, photo: loaded.photos[0] })
        announce('Photo replaced.')
      } else {
        announce(rejectionMessage(loaded.rejected) ?? '')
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
      seek(photoSettledAtMs(highlightIndex + 1, n, settings.durationScale))
    }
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
      ? 'Drag the highlighted photo to choose where it lands in the next one.'
      : selectedIndex >= 0
        ? 'This is the final photo.'
        : n === 1
          ? 'Add at least one more photo to make a video.'
          : n > 1
            ? 'Select a photo to choose where it lands in the next one.'
            : ''

  const locked = exporting || importing
  const downloadDisabled = n < MIN_PHOTOS || locked

  const playbackBar = (
    <PlaybackBar
      playing={playback.playing}
      totalMs={totalMs}
      clock={playback.clock}
      disabled={n === 0}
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
      <TopBar onDownload={download} downloadDisabled={downloadDisabled} downloadBusy={gatePending} downloadLabel="Download video" />
      <m.div
        key={motionOff ? 'static' : 'reveal'}
        className={styles.layout}
        variants={revealGroup}
        initial={motionOff ? false : 'hidden'}
        animate="show"
      >
        <Sidebar>
          <PhotosPanel
            photos={photos}
            selectedId={selectedId}
            disabled={exporting}
            busy={importing}
            canResetSamples={!!samples && samples.length > 0 && !onlySamples}
            onFiles={(files) => void addFiles(files)}
            onReplaceFile={(file) => void replaceFile(file)}
            onSelect={(id) => {
              setInteracted(true)
              dispatch({ type: 'select', id })
            }}
            onReorder={(from, to) => dispatch({ type: 'reorder', from, to })}
            onMove={(delta) => selectedId && dispatch({ type: 'move', id: selectedId, delta })}
            onRemove={removeSelected}
            onResetSamples={() => {
              if (!samples) return
              dispatch({ type: 'resetSamples', photos: samples })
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
        <Stage
          ready={samples !== null || n > 0}
          photos={photos}
          settings={settings}
          timeMs={playback.timeMs}
          totalMs={totalMs}
          clock={playback.clock}
          highlightIndex={highlightIndex}
          hint={hint}
          onLandingDrag={exporting ? undefined : dragLanding}
        >
          {!phone && <m.div variants={revealItem}>{playbackBar}</m.div>}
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
              left={settings.textLeft}
              right={settings.textRight}
              disabled={exporting}
              onChange={(patch) => dispatch({ type: 'setSettings', patch })}
            />
          </Panel>
        </Stage>
      </m.div>
      {phone && (
        <PhoneDock downloadDisabled={downloadDisabled} downloadBusy={gatePending} onDownload={download}>
          {playbackBar}
        </PhoneDock>
      )}
      <StatusRegion message={status} />
      <DropOverlay disabled={locked || gateOpen} onFiles={(files) => void addFiles(files)} />
      <AnimatePresence>
        {exp.progress !== null && <ExportProgress key="export" progress={exp.progress} onCancel={exp.cancel} />}
      </AnimatePresence>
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
