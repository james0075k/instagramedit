import { useEffect, useReducer, useRef } from 'react'
import type { Dispatch } from 'react'
import { editorReducer, initialState } from './reducer'
import type { EditorAction, EditorState } from './reducer'
import type { Photo } from '../types'

/** Frees bitmaps and video URLs that `prev` holds and `next` no longer does. */
function release(prev: readonly Photo[], next: readonly Photo[]): void {
  const bitmaps = new Set<ImageBitmap>()
  const urls = new Set<string>()
  for (const p of next) {
    bitmaps.add(p.preview)
    if (p.clip) {
      bitmaps.add(p.clip.endFrame)
      urls.add(p.clip.url)
    }
  }
  for (const p of prev) {
    if (p.sample) continue
    if (!bitmaps.has(p.preview)) p.preview.close()
    if (p.clip) {
      if (!bitmaps.has(p.clip.endFrame)) p.clip.endFrame.close()
      if (!urls.has(p.clip.url)) URL.revokeObjectURL(p.clip.url)
    }
  }
}

export function useEditor(samples: Photo[]): [EditorState, Dispatch<EditorAction>] {
  const [state, dispatch] = useReducer(editorReducer, samples, initialState)
  const prev = useRef<Photo[]>([...state.photos, ...state.stash])

  // Items parked in the other mode's list are still in use.
  useEffect(() => {
    const held = [...state.photos, ...state.stash]
    release(prev.current, held)
    prev.current = held
  }, [state.photos, state.stash])

  useEffect(() => () => release(prev.current, []), [])

  return [state, dispatch]
}
