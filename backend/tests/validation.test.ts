import { describe, it, expect } from 'vitest'
import { parseEvent } from '../src/validation'

describe('parseEvent', () => {
  it('accepts a full valid event', () => {
    const r = parseEvent({ type: 'video_created', photos: 12, format: 'vertical' })
    expect(r).toEqual({ ok: true, event: { type: 'video_created', photos: 12, format: 'vertical' } })
  })
  it('accepts a bare event', () => {
    expect(parseEvent({ type: 'follow_click' }).ok).toBe(true)
  })
  it.each([
    [{ type: 'hack' }],
    [{ type: 'upload', photos: 51 }],
    [{ type: 'upload', photos: 0 }],
    [{ type: 'upload', photos: 1.5 }],
    [{ type: 'upload', extra: 1 }],
    [{ type: 'upload', format: 'square' }],
    ['x'],
    [null],
  ])('rejects %j', (body) => {
    const r = parseEvent(body)
    expect(r.ok).toBe(false)
  })
})
