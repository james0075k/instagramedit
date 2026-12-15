import { describe, expect, it } from 'vitest'
import { scrollFade } from '../../src/components/scrollFade'

describe('scrollFade', () => {
  it('fades nothing when everything fits', () => {
    expect(scrollFade(0, 300, 300)).toBe('none')
    expect(scrollFade(0, 300, 290)).toBe('none')
  })

  it('fades the end when more items sit to the right', () => {
    expect(scrollFade(0, 300, 420)).toBe('end')
  })

  it('fades both edges in the middle of the strip', () => {
    expect(scrollFade(60, 300, 420)).toBe('both')
  })

  it('fades only the start at the end of the strip, within a 2px tolerance', () => {
    expect(scrollFade(120, 300, 420)).toBe('start')
    expect(scrollFade(119, 300, 420)).toBe('start')
  })

  it('treats sub-pixel offsets near the start as the start', () => {
    expect(scrollFade(0.6, 300, 420)).toBe('end')
  })
})
