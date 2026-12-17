import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showFooterStats, statsLine } from '../src/footerStats'

const stats = (users: number, videosCreated: number) => ({ users, videosCreated, followClicks: 0, uploads: 0 })

describe('statsLine', () => {
  it('shows people and videos, singular and plural, with grouping', () => {
    expect(statsLine(stats(1, 0), 'en-US')).toBe('1 person has used this')
    expect(statsLine(stats(1234, 1), 'en-US')).toBe('1,234 people have used this · 1 video made')
    expect(statsLine(stats(5, 42), 'en-US')).toBe('5 people have used this · 42 videos made')
  })
  it('shows nothing before anyone is counted', () => {
    expect(statsLine(stats(0, 3))).toBeNull()
  })
})

describe('showFooterStats', () => {
  let el: HTMLParagraphElement
  beforeEach(() => {
    localStorage.clear()
    el = document.createElement('p')
    el.setAttribute('data-site-stats', '')
    el.hidden = true
    document.body.append(el)
  })
  afterEach(() => {
    el.remove()
    vi.unstubAllGlobals()
  })

  it('counts a first visit once, then only reads the counts', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/api/events'
        ? new Response(JSON.stringify({ ok: true, stats: stats(7, 2) }), { status: 202 })
        : new Response(JSON.stringify(stats(8, 2)), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await showFooterStats()
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/events'])
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ type: 'visit' })
    expect(el.hidden).toBe(false)
    expect(el.textContent).toContain('7 people have used this')

    await showFooterStats()
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/events', '/api/stats'])
    expect(el.textContent).toContain('8 people have used this')
  })

  it('stays hidden when the backend is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })))
    await showFooterStats()
    expect(el.hidden).toBe(true)
    // Not counted, so the next visit tries again.
    expect(localStorage.getItem('ppu:counted')).toBeNull()
  })
})
