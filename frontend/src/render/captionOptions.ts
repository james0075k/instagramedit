import type { Settings } from '../types'
import { fontById } from './captionFont'
import type { RenderOptions } from './renderer'

/** Caption render options from the editor settings, shared by the preview and the export. */
export function captionOptions(settings: Settings): RenderOptions {
  const font = fontById(settings.fontId)
  return {
    textLeft: settings.textLeft,
    textRight: settings.textRight,
    fontFamily: font.family,
    fontWeight: font.weight,
    textScale: settings.textScale,
    textPos: settings.textLeftPos && settings.textRightPos ? { left: settings.textLeftPos, right: settings.textRightPos } : undefined,
  }
}
