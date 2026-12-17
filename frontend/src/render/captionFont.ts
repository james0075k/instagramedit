/**
 * Caption fonts shared by the preview and the export, so both measure and draw
 * text the same. Bundled fonts are self-hosted (the CSP allows only same-origin
 * fonts) and declared in captionFonts.css; a file is downloaded only when its
 * font is used. System fonts need no download. Uploaded fonts are registered at
 * runtime with the FontFace API and live for the visit.
 */
export type CaptionFontGroup = 'Serif' | 'Sans' | 'Display' | 'Handwriting' | 'Monospace' | 'System' | 'Your fonts'

export type CaptionFont = {
  id: string
  label: string
  /** CSS font-family list, first entry is the font itself. */
  family: string
  weight: number
  group: CaptionFontGroup
}

/** Caption font stack used by the default caption font. */
export const CAPTION_FONT = '"Instrument Serif", "Iowan Old Style", Georgia, serif'
export const DEFAULT_FONT_ID = 'instrument-serif'

const SERIF = 'Georgia, serif'
const SANS = 'system-ui, sans-serif'
const SCRIPT = 'cursive'

export const BUILT_IN_FONTS: readonly CaptionFont[] = [
  { id: DEFAULT_FONT_ID, label: 'Instrument Serif', family: CAPTION_FONT, weight: 400, group: 'Serif' },
  { id: 'playfair-display', label: 'Playfair Display', family: `"Playfair Display", ${SERIF}`, weight: 700, group: 'Serif' },
  { id: 'cinzel', label: 'Cinzel', family: `"Cinzel", ${SERIF}`, weight: 700, group: 'Serif' },
  { id: 'abril-fatface', label: 'Abril Fatface', family: `"Abril Fatface", ${SERIF}`, weight: 400, group: 'Serif' },
  { id: 'montserrat', label: 'Montserrat', family: `"Montserrat", ${SANS}`, weight: 800, group: 'Sans' },
  { id: 'poppins', label: 'Poppins', family: `"Poppins", ${SANS}`, weight: 600, group: 'Sans' },
  { id: 'oswald', label: 'Oswald', family: `"Oswald", ${SANS}`, weight: 600, group: 'Sans' },
  { id: 'bebas-neue', label: 'Bebas Neue', family: `"Bebas Neue", ${SANS}`, weight: 400, group: 'Display' },
  { id: 'anton', label: 'Anton', family: `"Anton", ${SANS}`, weight: 400, group: 'Display' },
  { id: 'lobster', label: 'Lobster', family: `"Lobster", ${SCRIPT}`, weight: 400, group: 'Display' },
  { id: 'pacifico', label: 'Pacifico', family: `"Pacifico", ${SCRIPT}`, weight: 400, group: 'Handwriting' },
  { id: 'dancing-script', label: 'Dancing Script', family: `"Dancing Script", ${SCRIPT}`, weight: 700, group: 'Handwriting' },
  { id: 'great-vibes', label: 'Great Vibes', family: `"Great Vibes", ${SCRIPT}`, weight: 400, group: 'Handwriting' },
  { id: 'caveat', label: 'Caveat', family: `"Caveat", ${SCRIPT}`, weight: 700, group: 'Handwriting' },
  { id: 'permanent-marker', label: 'Permanent Marker', family: `"Permanent Marker", ${SCRIPT}`, weight: 400, group: 'Handwriting' },
  { id: 'space-mono', label: 'Space Mono', family: `"Space Mono", monospace`, weight: 700, group: 'Monospace' },
  { id: 'sys-arial', label: 'Arial', family: 'Arial, Helvetica, sans-serif', weight: 700, group: 'System' },
  { id: 'sys-georgia', label: 'Georgia', family: 'Georgia, serif', weight: 400, group: 'System' },
  { id: 'sys-times', label: 'Times New Roman', family: '"Times New Roman", Times, serif', weight: 400, group: 'System' },
  { id: 'sys-courier', label: 'Courier New', family: '"Courier New", Courier, monospace', weight: 700, group: 'System' },
  { id: 'sys-impact', label: 'Impact', family: 'Impact, "Arial Black", sans-serif', weight: 400, group: 'System' },
  { id: 'sys-trebuchet', label: 'Trebuchet MS', family: '"Trebuchet MS", sans-serif', weight: 700, group: 'System' },
]

const custom = new Map<string, CaptionFont>()
const listeners = new Set<() => void>()

export function allFonts(): CaptionFont[] {
  return [...BUILT_IN_FONTS, ...custom.values()]
}

/** The font for an id; unknown ids (for example an uploaded font after a reload) fall back to the default. */
export function fontById(id: string | undefined): CaptionFont {
  return (id && (custom.get(id) ?? BUILT_IN_FONTS.find((f) => f.id === id))) || BUILT_IN_FONTS[0]
}

export function subscribeFonts(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const FONT_FILE_ACCEPT = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2'
const MAX_FONT_BYTES = 10 * 1024 * 1024

/** Registers an uploaded font file and returns its entry. Throws when the file is not a usable font. */
export async function addFontFile(file: File): Promise<CaptionFont> {
  if (file.size > MAX_FONT_BYTES) throw new Error('That font file is larger than 10 MB.')
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('Choose a .ttf, .otf, .woff or .woff2 font file.')
  const label = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 40) || 'My font'
  const id = `custom-${custom.size + 1}`
  const familyName = `PPU Upload ${custom.size + 1}`
  const face = new FontFace(familyName, await file.arrayBuffer())
  await face.load()
  document.fonts.add(face)
  const font: CaptionFont = { id, label, family: `"${familyName}", ${SANS}`, weight: 400, group: 'Your fonts' }
  custom.set(id, font)
  listeners.forEach((fn) => fn())
  return font
}

/** CSS font shorthand for canvas: weight, size and family. */
export function canvasFont(font: Pick<CaptionFont, 'family' | 'weight'>, px: number): string {
  return `${font.weight} ${px}px ${font.family}`
}

/** Makes sure the font's file is downloaded before drawing; never rejects. */
export async function loadCaptionFont(font: CaptionFont): Promise<void> {
  try {
    if (typeof document !== 'undefined' && document.fonts) await document.fonts.load(canvasFont(font, 48))
  } catch {
    // Rendering falls back to the next font in the stack.
  }
}
