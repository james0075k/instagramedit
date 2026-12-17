import { describe, it, expect } from 'vitest'
import { BUILT_IN_FONTS, DEFAULT_FONT_ID, canvasFont, fontById } from '../../src/render/captionFont'
import { captionOptions } from '../../src/render/captionOptions'
import { DEFAULT_SETTINGS } from '../../src/editor/reducer'

describe('caption fonts', () => {
  it('has unique ids and the default first', () => {
    const ids = BUILT_IN_FONTS.map((f) => f.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[0]).toBe(DEFAULT_FONT_ID)
    expect(BUILT_IN_FONTS.length).toBeGreaterThanOrEqual(15)
  })
  it('falls back to the default for unknown ids (an uploaded font after a reload)', () => {
    expect(fontById('custom-7').id).toBe(DEFAULT_FONT_ID)
    expect(fontById(undefined).id).toBe(DEFAULT_FONT_ID)
    expect(fontById('bebas-neue').label).toBe('Bebas Neue')
  })
  it('builds a canvas font with weight, size and family', () => {
    expect(canvasFont({ family: '"Anton", sans-serif', weight: 400 }, 48)).toBe('400 48px "Anton", sans-serif')
  })
  it('turns settings into render options', () => {
    const o = captionOptions({ ...DEFAULT_SETTINGS, fontId: 'montserrat', textLeft: 'A', textScale: 1.5 })
    expect(o).toMatchObject({ textLeft: 'A', fontWeight: 800, textScale: 1.5 })
    expect(o.fontFamily).toContain('Montserrat')
    expect(o.textPos).toEqual({ left: DEFAULT_SETTINGS.textLeftPos, right: DEFAULT_SETTINGS.textRightPos })
  })
})
