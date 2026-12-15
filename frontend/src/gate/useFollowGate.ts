import { useCallback, useSyncExternalStore } from 'react'

const KEY = 'ppu:followed'

// Used only when localStorage is unavailable (private mode): lives for the session.
let memoryFollowed = false
const listeners = new Set<() => void>()

function read(): boolean {
  if (memoryFollowed) return true
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export function useFollowGate(): { unlocked: boolean; markFollowed(): void } {
  const unlocked = useSyncExternalStore(subscribe, read, () => false)

  const markFollowed = useCallback(() => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      memoryFollowed = true
    }
    listeners.forEach((l) => l())
  }, [])

  return { unlocked, markFollowed }
}
