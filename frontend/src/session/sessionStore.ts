import type { Landing, Settings } from '../types'

/**
 * On-device copy of the last editing session (IndexedDB), so a phone that
 * discards the tab while the user is on Instagram can bring the photos back.
 * Nothing here ever leaves the device. Every call fails silently.
 */

const DB_NAME = 'photo-pile-up'
const DB_VERSION = 1
const FILES = 'files'
const META = 'meta'
const META_KEY = 'session'

export interface SessionEntry {
  file: File
  landing: Landing
}

export interface SavedSession {
  entries: SessionEntry[]
  settings: Settings
}

type StoredFile = { data: ArrayBuffer; name: string; type: string; lastModified: number }
type StoredMeta = { ids: string[]; landings: Record<string, Landing>; settings: Settings; savedAt: number }

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('aborted'))
  })
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('IndexedDB is not available'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES)
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB is blocked'))
  })
}

// Writes run one at a time, in call order, so a clear never races a slower save.
let writes: Promise<unknown> = Promise.resolve()
function queued(fn: () => Promise<void>): Promise<void> {
  const next = writes.then(fn, fn)
  writes = next.catch(() => undefined)
  return next
}

async function withDb<T>(fallback: T, fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  let db: IDBDatabase | undefined
  try {
    db = await openDb()
    return await fn(db)
  } catch {
    return fallback
  } finally {
    db?.close()
  }
}

/**
 * Saves the photos (in order) with their landings and the settings. Each file
 * is written once per id; later saves only update the order, landings and
 * settings, and delete files no longer in the session. An empty list clears it.
 */
export async function saveSession(
  photos: readonly { id: string; file: File; landing: Landing }[],
  settings: Settings,
): Promise<void> {
  if (photos.length === 0) return clearSession()
  // Snapshot now: the caller's list may change before this write runs.
  photos = photos.slice()
  return queued(() => withDb(undefined, async (db) => {
    const known = new Set(
      (await request(db.transaction(FILES, 'readonly').objectStore(FILES).getAllKeys())).map(String),
    )
    // Read file bytes before opening the write transaction (it would auto-commit across awaits).
    const fresh: [string, StoredFile][] = []
    for (const p of photos) {
      if (known.has(p.id)) continue
      fresh.push([
        p.id,
        { data: await p.file.arrayBuffer(), name: p.file.name, type: p.file.type, lastModified: p.file.lastModified },
      ])
    }
    const ids = photos.map((p) => p.id)
    const keep = new Set(ids)
    const meta: StoredMeta = {
      ids,
      landings: Object.fromEntries(photos.map((p) => [p.id, p.landing])),
      settings,
      savedAt: Date.now(),
    }
    const tx = db.transaction([FILES, META], 'readwrite')
    const files = tx.objectStore(FILES)
    for (const [id, value] of fresh) files.put(value, id)
    for (const id of known) if (!keep.has(id)) files.delete(id)
    tx.objectStore(META).put(meta, META_KEY)
    await done(tx)
  }))
}

/** The saved session, or null if there is none (or it cannot be read). */
export async function loadSession(): Promise<SavedSession | null> {
  return withDb<SavedSession | null>(null, async (db) => {
    const meta = (await request(db.transaction(META, 'readonly').objectStore(META).get(META_KEY))) as
      | StoredMeta
      | undefined
    if (!meta || meta.ids.length === 0) return null
    const files = db.transaction(FILES, 'readonly').objectStore(FILES)
    const stored = await Promise.all(meta.ids.map((id) => request(files.get(id)) as Promise<StoredFile | undefined>))
    const entries: SessionEntry[] = []
    stored.forEach((f, i) => {
      if (!f) return
      entries.push({
        file: new File([f.data], f.name, { type: f.type, lastModified: f.lastModified }),
        landing: meta.landings[meta.ids[i]] ?? { x: 50, y: 50 },
      })
    })
    return entries.length > 0 ? { entries, settings: meta.settings } : null
  })
}

/** Forgets the saved session. */
export function clearSession(): Promise<void> {
  return queued(() =>
    withDb(undefined, async (db) => {
      const tx = db.transaction([FILES, META], 'readwrite')
      tx.objectStore(FILES).clear()
      tx.objectStore(META).clear()
      await done(tx)
    }),
  )
}
