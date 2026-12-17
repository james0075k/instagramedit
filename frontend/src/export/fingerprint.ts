import type { Photo, Settings } from '../types'

/**
 * Stable key for "the video these inputs would produce". Any change to photo
 * order, a landing or a setting yields a different string, so a cached export
 * can be reused only when nothing that affects the pixels has changed.
 */
export function videoFingerprint(photos: Photo[], settings: Settings): string {
  return JSON.stringify({
    p: photos.map((p) => [p.id, p.landing.x, p.landing.y, p.clip?.clipMs]),
    s: [
      settings.format,
      settings.quality,
      settings.durationScale,
      settings.textLeft,
      settings.textRight,
      settings.fontId,
      settings.textScale,
      settings.textLeftPos?.x, settings.textLeftPos?.y,
      settings.textRightPos?.x, settings.textRightPos?.y,
    ],
  })
}
