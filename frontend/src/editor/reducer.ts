import { MAX_PHOTOS, MAX_VIDEOS } from '../config/site'
import { DEFAULT_FONT_ID } from '../render/captionFont'
import { DEFAULT_TEXT_POS } from '../render/renderer'
import type { Landing, MediaMode, Photo, Settings } from '../types'

export type EditorState = {
  /** Items of the current mode, in order. */
  photos: Photo[]
  /** Items of the other mode, kept while it is not shown, so switching back loses nothing. */
  stash: Photo[]
  selectedId: string | null
  settings: Settings
  exporting: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'photo',
  format: 'horizontal',
  quality: 'hd',
  durationScale: 1,
  textLeft: '',
  textRight: '',
  fontId: DEFAULT_FONT_ID,
  textScale: 1,
  textLeftPos: { ...DEFAULT_TEXT_POS.left },
  textRightPos: { ...DEFAULT_TEXT_POS.right },
}

export type EditorAction =
  | { type: 'add'; photos: Photo[] }
  | { type: 'remove'; id: string }
  | { type: 'replace'; id: string; photo: Photo }
  | { type: 'move'; id: string; delta: -1 | 1 }
  | { type: 'reorder'; from: number; to: number }
  | { type: 'select'; id: string | null }
  | { type: 'setLanding'; id: string; landing: Landing }
  | { type: 'resetSamples'; photos: Photo[] }
  | { type: 'setSettings'; patch: Partial<Settings> }
  | { type: 'setExporting'; value: boolean }
  /** Switches between photos and videos; each keeps its own list. */
  | { type: 'setMode'; mode: MediaMode }

const MAX_TEXT = 40

export function initialState(samples: Photo[]): EditorState {
  return { photos: samples, stash: [], selectedId: null, settings: { ...DEFAULT_SETTINGS }, exporting: false }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function validPos(p: Landing | undefined, fallback: Landing): Landing {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return { ...fallback }
  return { x: clamp(p.x, 0, 100), y: clamp(p.y, 0, 100) }
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function editorReducer(s: EditorState, a: EditorAction): EditorState {
  if (s.exporting && a.type !== 'setExporting') return s
  switch (a.type) {
    case 'add': {
      const onlySamples = s.photos.length > 0 && s.photos.every((p) => p.sample)
      const base = onlySamples ? [] : s.photos
      // Only the current mode's kind of item is ever added.
      const video = s.settings.mode === 'video'
      const incoming = a.photos.filter((p) => !!p.clip === video)
      const photos = [...base, ...incoming].slice(0, video ? MAX_VIDEOS : MAX_PHOTOS)
      return { ...s, photos, selectedId: onlySamples ? null : s.selectedId }
    }
    case 'remove': {
      if (!s.photos.some((p) => p.id === a.id)) return s
      return {
        ...s,
        photos: s.photos.filter((p) => p.id !== a.id),
        selectedId: s.selectedId === a.id ? null : s.selectedId,
      }
    }
    case 'replace': {
      const i = s.photos.findIndex((p) => p.id === a.id)
      if (i < 0 || !!a.photo.clip !== (s.settings.mode === 'video')) return s
      const photos = s.photos.slice()
      photos[i] = { ...a.photo, landing: s.photos[i].landing }
      return { ...s, photos, selectedId: s.selectedId === a.id ? a.photo.id : s.selectedId }
    }
    case 'move': {
      const i = s.photos.findIndex((p) => p.id === a.id)
      const j = i + a.delta
      if (i < 0 || j < 0 || j >= s.photos.length) return s
      return { ...s, photos: moveItem(s.photos, i, j) }
    }
    case 'reorder': {
      const photos = moveItem(s.photos, a.from, a.to)
      return photos === s.photos ? s : { ...s, photos }
    }
    case 'select':
      return { ...s, selectedId: a.id }
    case 'setLanding': {
      const landing = { x: clamp(a.landing.x, 0, 100), y: clamp(a.landing.y, 0, 100) }
      return { ...s, photos: s.photos.map((p) => (p.id === a.id ? { ...p, landing } : p)) }
    }
    case 'resetSamples':
      // Samples are photos: in video mode they wait in the photo list.
      if (s.settings.mode === 'video') return { ...s, stash: a.photos }
      return { ...s, photos: a.photos, selectedId: null }
    case 'setSettings': {
      // The mode only changes through setMode, which also swaps the lists.
      const settings: Settings = { ...s.settings, ...a.patch, mode: s.settings.mode }
      if (a.patch.durationScale !== undefined) settings.durationScale = clamp(a.patch.durationScale, 0.5, 2)
      if (a.patch.textLeft !== undefined) settings.textLeft = a.patch.textLeft.slice(0, MAX_TEXT)
      if (a.patch.textRight !== undefined) settings.textRight = a.patch.textRight.slice(0, MAX_TEXT)
      if (a.patch.textScale !== undefined) settings.textScale = Number.isFinite(a.patch.textScale) ? clamp(a.patch.textScale, 0.5, 2) : 1
      if (typeof settings.fontId !== 'string') settings.fontId = DEFAULT_FONT_ID
      settings.textLeftPos = validPos(settings.textLeftPos, DEFAULT_TEXT_POS.left)
      settings.textRightPos = validPos(settings.textRightPos, DEFAULT_TEXT_POS.right)
      return { ...s, settings }
    }
    case 'setExporting':
      return { ...s, exporting: a.value }
    case 'setMode': {
      if (a.mode === s.settings.mode) return s
      return { ...s, photos: s.stash, stash: s.photos, selectedId: null, settings: { ...s.settings, mode: a.mode } }
    }
  }
}
