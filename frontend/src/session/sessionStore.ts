import type { Landing, Settings } from '../types'

/**
 * On-device copy of the last editing session (IndexedDB), so a phone that
 * discards the tab while the user is on Instagram can bring the photos back.
 * Nothing here ever leaves the device. Every call fails silently.
 *
 * Photos are stored as Blobs (kept on disk by the browser, never read into
 * memory here), one small transaction per photo, keyed by the photo's id.
 * Restored photos keep that id, so a later save does not rewrite them.
 */

const DB_NAME = 'photo-pile-up'
const DB_VERSION = 2
const FILES = 'files'
const META = 'meta'
const META_KEY = 'session'

/** Sessions older than this are not offered, and are deleted. */
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export interface SessionInfo {
  count: number
  savedAt: number
  settings: Settings
}

export interface SessionEntry {
  /** The stored id; reuse it as the photo id so later saves skip this photo. */
  key: string
  file: File
  landing: Landing
}

export interface SavedSession {
  entries: SessionEntry[]
  settings: Settings
}

/** `blob` normally; `data` where the browser cannot store Blobs in IndexedDB. */
type StoredFile = { blob?: Blob; data?: ArrayBuffer; name: string; type: string; lastModified: number }
type StoredMeta = { keys: string[]; landings: Record<string, Landing>; settings: Settings; savedAt: number }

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
      // Version 1 stored ArrayBuffers under another layout: start over.
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
      db.createObjectStore(FILES)
      db.createObjectStore(META)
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

async function clearStores(db: IDBDatabase): Promise<void> {
  const tx = db.transaction([FILES, META], 'readwrite')
  tx.objectStore(FILES).clear()
  tx.objectStore(META).clear()
  await done(tx)
}

async function readMeta(db: IDBDatabase): Promise<StoredMeta | null> {
  const meta = (await request(db.transaction(META, 'readonly').objectStore(META).get(META_KEY))) as
    | StoredMeta
    | undefined
  if (!meta || !Array.isArray(meta.keys) || meta.keys.length === 0) return null
  if (!(Date.now() - meta.savedAt <= SESSION_MAX_AGE_MS)) {
    await clearStores(db)
    return null
  }
  return meta
}

async function putValue(db: IDBDatabase, key: string, value: StoredFile): Promise<void> {
  const tx = db.transaction(FILES, 'readwrite')
  tx.objectStore(FILES).put(value, key)
  await done(tx)
}

// Some engines (for example some WebKit builds and private modes) refuse Blobs in IndexedDB.
let blobsRefused = false

/** Writes one photo; false if it cannot be stored at all (for example the quota is full). */
async function putFile(db: IDBDatabase, key: string, file: File): Promise<boolean> {
  const head = { name: file.name, type: file.type, lastModified: file.lastModified }
  if (!blobsRefused) {
    try {
      await putValue(db, key, { ...head, blob: file })
      return true
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'QuotaExceededError') return false
      blobsRefused = true
    }
  }
  // Fallback: this one photo's bytes, read just before its own write.
  try {
    await putValue(db, key, { ...head, data: await file.arrayBuffer() })
    return true
  } catch {
    return false
  }
}

/**
 * Saves the photos (in order, keyed by id) with their landings and the
 * settings. New photos are written one per transaction; kept photos are not
 * written again; removed photos are deleted. If a photo cannot be written
 * (for example the storage quota is full) the whole session is cleared, so a
 * stale one is never offered later. An empty list clears it.
 */
export async function saveSession(
  photos: readonly { id: string; file: File; landing: Landing }[],
  settings: Settings,
): Promise<void> {
  if (photos.length === 0) return clearSession()
  // Snapshot now: the caller's list may change before this write runs.
  const list = photos.map((p) => ({ id: p.id, file: p.file, landing: p.landing }))
  return queued(() =>
    withDb(undefined, async (db) => {
      const known = new Set(
        (await request(db.transaction(FILES, 'readonly').objectStore(FILES).getAllKeys())).map(String),
      )
      for (const p of list) {
        if (known.has(p.id)) continue
        if (!(await putFile(db, p.id, p.file))) {
          await clearStores(db)
          return
        }
        known.add(p.id)
      }
      const keys = list.map((p) => p.id)
      const keep = new Set(keys)
      const meta: StoredMeta = {
        keys,
        landings: Object.fromEntries(list.map((p) => [p.id, p.landing])),
        settings,
        savedAt: Date.now(),
      }
      const tx = db.transaction([FILES, META], 'readwrite')
      const files = tx.objectStore(FILES)
      for (const id of known) if (!keep.has(id)) files.delete(id)
      tx.objectStore(META).put(meta, META_KEY)
      await done(tx)
    }),
  )
}

/** Count, age and settings of the saved session, without touching the photos. */
export async function peekSession(): Promise<SessionInfo | null> {
  return withDb<SessionInfo | null>(null, async (db) => {
    const meta = await readMeta(db)
    return meta ? { count: meta.keys.length, savedAt: meta.savedAt, settings: meta.settings } : null
  })
}

/** The saved session with its photos, or null if there is none (or it cannot be read). */
export async function loadSession(): Promise<SavedSession | null> {
  return withDb<SavedSession | null>(null, async (db) => {
    const meta = await readMeta(db)
    if (!meta) return null
    const files = db.transaction(FILES, 'readonly').objectStore(FILES)
    const stored = await Promise.all(meta.keys.map((k) => request(files.get(k)) as Promise<StoredFile | undefined>))
    const entries: SessionEntry[] = []
    stored.forEach((f, i) => {
      if (!f) return
      const key = meta.keys[i]
      // Wrapping the stored Blob in a File does not read its bytes.
      const bytes = f.blob ?? f.data
      if (!bytes) return
      const file = new File([bytes], f.name, { type: f.type, lastModified: f.lastModified })
      entries.push({ key, file, landing: meta.landings[key] ?? { x: 50, y: 50 } })
    })
    return entries.length > 0 ? { entries, settings: meta.settings } : null
  })
}

/** Forgets the saved session. */
/** Test hook: forget that this engine refused Blobs. */
export function resetBlobSupportForTests(): void {
  blobsRefused = false
}

export function clearSession(): Promise<void> {
  return queued(() => withDb(undefined, clearStores))
}
