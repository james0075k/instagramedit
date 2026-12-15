import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import { clearSession, loadSession, saveSession } from '../../src/session/sessionStore'

const file = (name: string, body = name) => new File([body], name, { type: 'image/jpeg', lastModified: 1234 })
const entry = (id: string, x = 10) => ({ id, file: file(`${id}.jpg`), landing: { x, y: 20 } })

beforeEach(() => {
  // A fresh database for every test.
  vi.stubGlobal('indexedDB', new IDBFactory())
})

afterEach(() => vi.unstubAllGlobals())

describe('sessionStore', () => {
  it('returns null when nothing was saved', async () => {
    expect(await loadSession()).toBeNull()
  })

  it('round-trips files, order, landings and settings', async () => {
    const settings = { ...DEFAULT_SETTINGS, format: 'vertical' as const, textLeft: 'Hi' }
    await saveSession([entry('a', 11), entry('b', 22)], settings)
    const s = await loadSession()
    expect(s).not.toBeNull()
    expect(s!.settings).toEqual(settings)
    expect(s!.entries.map((e) => e.file.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(s!.entries.map((e) => e.landing.x)).toEqual([11, 22])
    expect(s!.entries[0].file.type).toBe('image/jpeg')
    expect(s!.entries[0].file.lastModified).toBe(1234)
    expect(await s!.entries[1].file.text()).toBe('b.jpg')
  })

  it('a later save replaces order and drops removed photos', async () => {
    await saveSession([entry('a'), entry('b'), entry('c')], DEFAULT_SETTINGS)
    await saveSession([entry('c', 5), entry('a', 6)], DEFAULT_SETTINGS)
    const s = await loadSession()
    expect(s!.entries.map((e) => e.file.name)).toEqual(['c.jpg', 'a.jpg'])
    expect(s!.entries.map((e) => e.landing.x)).toEqual([5, 6])
  })

  it('an empty save or clearSession forgets the session', async () => {
    await saveSession([entry('a'), entry('b')], DEFAULT_SETTINGS)
    await saveSession([], DEFAULT_SETTINGS)
    expect(await loadSession()).toBeNull()
    await saveSession([entry('a'), entry('b')], DEFAULT_SETTINGS)
    await clearSession()
    expect(await loadSession()).toBeNull()
  })

  it('fails silently when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await expect(saveSession([entry('a')], DEFAULT_SETTINGS)).resolves.toBeUndefined()
    await expect(loadSession()).resolves.toBeNull()
    await expect(clearSession()).resolves.toBeUndefined()
  })

  it('fails silently when opening the database throws', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('SecurityError')
      },
    })
    await expect(saveSession([entry('a')], DEFAULT_SETTINGS)).resolves.toBeUndefined()
    await expect(loadSession()).resolves.toBeNull()
  })
})
