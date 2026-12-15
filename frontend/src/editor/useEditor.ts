import { useEffect, useReducer, useRef } from 'react'
import type { Dispatch } from 'react'
import { editorReducer, initialState } from './reducer'
import type { EditorAction, EditorState } from './reducer'
import type { Photo } from '../types'

export function useEditor(samples: Photo[]): [EditorState, Dispatch<EditorAction>] {
  const [state, dispatch] = useReducer(editorReducer, samples, initialState)
  const prev = useRef<Photo[]>(state.photos)

  useEffect(() => {
    const present = new Set(state.photos.map((p) => p.preview))
    for (const p of prev.current) {
      if (!p.sample && !present.has(p.preview)) p.preview.close()
    }
    prev.current = state.photos
  }, [state.photos])

  useEffect(
    () => () => {
      for (const p of prev.current) if (!p.sample) p.preview.close()
    },
    [],
  )

  return [state, dispatch]
}
