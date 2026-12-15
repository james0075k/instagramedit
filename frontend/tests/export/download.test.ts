import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'
import { exportFilename, triggerDownload } from '../../src/export/download'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('exportFilename', () => {
  it('builds photo-pile-up-<format>-<quality>.<ext>', () => {
    expect(exportFilename({ ...DEFAULT_SETTINGS, format: 'vertical', quality: '4k' }, 'mp4')).toBe(
      'photo-pile-up-vertical-4k.mp4',
    )
    expect(exportFilename({ ...DEFAULT_SETTINGS }, 'webm')).toBe('photo-pile-up-horizontal-hd.webm')
  })
})

describe('triggerDownload', () => {
  it('clicks a temporary download link and revokes the URL after 60 s', () => {
    vi.useFakeTimers()
    const create = vi.fn(() => 'blob:fake')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this)
    })
    const blob = new Blob(['x'], { type: 'video/mp4' })
    triggerDownload(blob, 'photo-pile-up-horizontal-hd.mp4')
    expect(create).toHaveBeenCalledWith(blob)
    expect(clicked).toHaveLength(1)
    expect(clicked[0].download).toBe('photo-pile-up-horizontal-hd.mp4')
    expect(clicked[0].getAttribute('href')).toBe('blob:fake')
    expect(document.body.contains(clicked[0])).toBe(false)
    vi.advanceTimersByTime(59_999)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(revoke).toHaveBeenCalledWith('blob:fake')
  })
})
