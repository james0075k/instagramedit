// @vitest-environment node
// Node's own Blob and File (not jsdom's) so fake-indexeddb can store them as browsers do.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import {
  clearSession,
  loadSession,
  peekSession,
  resetBlobSupportForTests,
  saveSession,
  SESSION_MAX_AGE_MS,
} from '../../src/session/sessionStore'

const file = (name: string, body = name) => new File([body], name, { type: 'image/jpeg', lastModified: 1234 })
const files = new Map<string, File>()
const photo = (id: string, x = 10) => {
  if (!files.has(id)) files.set(id, file(`${id}.jpg`))
  return { id, file: files.get(id)!, landing: { x, y: 20 } }
}

beforeEach(() => {
  files.clear()
  resetBlobSupportForTests()
  // A fresh database for every test.
  vi.stubGlobal('indexedDB', new IDBFactory())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sessionStore', () => {
  it('returns null when nothing was saved', async () => {
    expect(await peekSession()).toBeNull()
    expect(await loadSession()).toBeNull()
  })

  it('peek reads only the count and settings; load returns files with their stored keys', async () => {
    const settings = { ...DEFAULT_SETTINGS, format: 'vertical' as const, textLeft: 'Hi' }
    await saveSession([photo('a', 11), photo('b', 22)], settings)
    const getSpy = vi.spyOn(IDBObjectStore.prototype, 'get')
    const info = await peekSession()
    expect(info).toMatchObject({ count: 2, settings })
    // One read: the metadata record, no photo blobs.
    expect(getSpy).toHaveBeenCalledTimes(1)
    const s = await loadSession()
    expect(s!.settings).toEqual(settings)
    expect(s!.entries.map((e) => e.key)).toEqual(['a', 'b'])
    expect(s!.entries.map((e) => e.file.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(s!.entries.map((e) => e.landing.x)).toEqual([11, 22])
    expect(s!.entries[0].file.type).toBe('image/jpeg')
    expect(s!.entries[0].file.lastModified).toBe(1234)
    expect(await s!.entries[1].file.text()).toBe('b.jpg')
  })

  it('writes each photo once, in its own transaction, and never rewrites kept photos', async () => {
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    const tx = vi.spyOn(IDBDatabase.prototype, 'transaction')
    await saveSession([photo('a'), photo('b'), photo('c')], DEFAULT_SETTINGS)
    const filePuts = () => put.mock.calls.filter(([v]) => (v as { blob?: unknown }).blob !== undefined).length
    expect(filePuts()).toBe(3)
    const writeTx = tx.mock.calls.filter(([stores, mode]) => mode === 'readwrite' && stores === 'files')
    expect(writeTx.length).toBeGreaterThanOrEqual(3)
    // Same ids (as after a restore): only metadata is written.
    await saveSession([photo('c', 5), photo('a', 6)], DEFAULT_SETTINGS)
    expect(filePuts()).toBe(3)
    const s = await loadSession()
    expect(s!.entries.map((e) => e.key)).toEqual(['c', 'a'])
    expect(s!.entries.map((e) => e.landing.x)).toEqual([5, 6])
  })

  it('deletes stored photos the user removed', async () => {
    await saveSession([photo('a'), photo('b'), photo('c')], DEFAULT_SETTINGS)
    await saveSession([photo('a')], DEFAULT_SETTINGS)
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const open = indexedDB.open('photo-pile-up')
      open.onsuccess = () => {
        const req = open.result.transaction('files').objectStore('files').getAllKeys()
        req.onsuccess = () => {
          open.result.close()
          resolve(req.result)
        }
      }
    })
    expect(keys).toEqual(['a'])
  })

  it('an empty save or clearSession forgets the session', async () => {
    await saveSession([photo('a'), photo('b')], DEFAULT_SETTINGS)
    await saveSession([], DEFAULT_SETTINGS)
    expect(await peekSession()).toBeNull()
    await saveSession([photo('a'), photo('b')], DEFAULT_SETTINGS)
    await clearSession()
    expect(await loadSession()).toBeNull()
  })

  it('ignores and clears sessions older than 7 days', async () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    await saveSession([photo('a')], DEFAULT_SETTINGS)
    vi.spyOn(Date, 'now').mockReturnValue(now + SESSION_MAX_AGE_MS + 1)
    expect(await peekSession()).toBeNull()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    expect(await peekSession()).toBeNull()
    expect(await loadSession()).toBeNull()
  })

  it('a failed photo write (quota) clears the session instead of keeping a stale one', async () => {
    await saveSession([photo('a')], DEFAULT_SETTINGS)
    expect(await peekSession()).not.toBeNull()
    const real = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'files') throw new DOMException('full', 'QuotaExceededError')
      return real.apply(this, args)
    })
    await saveSession([photo('a'), photo('b')], DEFAULT_SETTINGS)
    expect(await peekSession()).toBeNull()
  })

  it('falls back to bytes where the browser cannot store Blobs, one photo at a time', async () => {
    const real = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      const v = args[0] as { blob?: unknown }
      if (this.name === 'files' && v.blob !== undefined) throw new DOMException('no blobs', 'DataCloneError')
      return real.apply(this, args)
    })
    await saveSession([photo('a'), photo('b')], DEFAULT_SETTINGS)
    const s = await loadSession()
    expect(s!.entries.map((e) => e.file.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(await s!.entries[0].file.text()).toBe('a.jpg')
  })

  it('fails silently when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(saveSession([photo('a')], DEFAULT_SETTINGS)).resolves.toBeUndefined()
    await expect(peekSession()).resolves.toBeNull()
    await expect(loadSession()).resolves.toBeNull()
    await expect(clearSession()).resolves.toBeUndefined()
  })

  it('fails silently when opening the database throws', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('SecurityError')
      },
    })
    await expect(saveSession([photo('a')], DEFAULT_SETTINGS)).resolves.toBeUndefined()
    await expect(peekSession()).resolves.toBeNull()
  })
})
