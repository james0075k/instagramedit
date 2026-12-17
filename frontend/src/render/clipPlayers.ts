import { createVideoElement } from '../photos/video'

/** Drift (s) tolerated while playing before the player is re-seeked to the clock. */
const PLAY_DRIFT_S = 0.25
/** Difference (s) that triggers a seek while paused or scrubbing. */
const PAUSED_DRIFT_S = 0.02

type Entry = { el: HTMLVideoElement; url: string; frameCb?: number }

/**
 * Hidden, muted players for the preview, following the playback clock. Every
 * clip that is drawn big enough plays: full-screen, and also once it has shrunk
 * into the next items (it loops there). A clip shrunk to a few pixels is drawn
 * from a still frame and its player is freed. Besides those, only the next clip
 * to start is loaded, parked on its first frame. Frames from several players
 * cause one redraw per animation frame. Nothing plays while the tab is hidden.
 */
export class ClipPlayers {
  private readonly entries = new Map<string, Entry>()

  private readonly notify: () => void

  private redraw = 0

  /** One redraw per animation frame, however many players have a new frame. */
  private readonly onFrame = (): void => {
    if (this.redraw || typeof requestAnimationFrame === 'undefined') {
      if (!this.redraw) this.notify()
      return
    }
    this.redraw = requestAnimationFrame(() => {
      this.redraw = 0
      this.notify()
    })
  }

  private hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'

  private readonly onVisibility = (): void => {
    this.hidden = document.visibilityState === 'hidden'
    if (this.hidden) for (const e of this.entries.values()) e.el.pause()
  }

  constructor(onFrame: () => void) {
    this.notify = onFrame
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility)
  }

  private entry(id: string, url: string): Entry {
    const hit = this.entries.get(id)
    if (hit && hit.url === url) return hit
    if (hit) this.drop(id)
    const el = createVideoElement(url)
    // Shrunk clips loop; the clock keeps them in step after each wrap.
    el.loop = true
    el.addEventListener('seeked', this.onFrame)
    el.addEventListener('loadeddata', this.onFrame)
    const e: Entry = { el, url }
    this.entries.set(id, e)
    return e
  }

  private drop(id: string): void {
    const e = this.entries.get(id)
    if (!e) return
    e.el.pause()
    e.el.removeEventListener('seeked', this.onFrame)
    e.el.removeEventListener('loadeddata', this.onFrame)
    e.el.removeAttribute('src')
    e.el.load()
    this.entries.delete(id)
  }

  /** Redraws on every decoded frame while the clip plays. */
  private watchFrames(e: Entry): void {
    const el = e.el as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number
    }
    if (!el.requestVideoFrameCallback || e.frameCb !== undefined) return
    const loop = () => {
      e.frameCb = undefined
      if (el.paused) return
      this.onFrame()
      e.frameCb = el.requestVideoFrameCallback!(loop)
    }
    e.frameCb = el.requestVideoFrameCallback(loop)
  }

  /**
   * Keeps the players in step with the preview. `live` lists the clips being
   * drawn as video, each with the media time (s) it should show; `next` is the
   * clip that starts next, preloaded. Every other player is released. Returns
   * the players that have a frame to draw; any clip missing from it is drawn
   * from its still frame.
   */
  sync(
    live: readonly { id: string; url: string; seconds: number }[],
    next: { id: string; url: string } | null,
    playing: boolean,
  ): Map<string, HTMLVideoElement> {
    const keep = new Set(live.map((l) => l.id))
    if (next) keep.add(next.id)
    for (const id of [...this.entries.keys()]) if (!keep.has(id)) this.drop(id)
    if (next && !live.some((l) => l.id === next.id)) {
      const n = this.entry(next.id, next.url)
      if (!n.el.paused) n.el.pause()
      if (n.el.currentTime !== 0 && !n.el.seeking) n.el.currentTime = 0
    }
    const ready = new Map<string, HTMLVideoElement>()
    for (const l of live) {
      const e = this.entry(l.id, l.url)
      const el = e.el
      // A looping clip can be just before or just after its wrap: measure the short way round.
      const d = Math.abs(el.currentTime - l.seconds)
      const drift = Number.isFinite(el.duration) && el.duration > 0 ? Math.min(d, el.duration - d) : d
      if (playing && !this.hidden) {
        if (el.paused) {
          if (drift > PAUSED_DRIFT_S) el.currentTime = l.seconds
          void el.play().catch(() => undefined)
          this.watchFrames(e)
        } else if (drift > PLAY_DRIFT_S && !el.seeking) {
          el.currentTime = l.seconds
        }
      } else {
        if (!el.paused) el.pause()
        if (drift > PAUSED_DRIFT_S && !el.seeking) el.currentTime = l.seconds
      }
      if (el.readyState >= 2) ready.set(l.id, el)
    }
    return ready
  }

  /** How many players exist (for tests and diagnostics). */
  get size(): number {
    return this.entries.size
  }

  dispose(): void {
    if (this.redraw) cancelAnimationFrame(this.redraw)
    this.redraw = 0
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility)
    for (const id of [...this.entries.keys()]) this.drop(id)
  }
}
