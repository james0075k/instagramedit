import type { Settings } from '../types'

const REVOKE_AFTER_MS = 60_000

export function exportFilename(settings: Settings, ext: string): string {
  return `photo-pile-up-${settings.format}-${settings.quality}.${ext}`
}

/** Saves `blob` via a temporary `<a download>`; the object URL is revoked after 60 s. */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  try {
    a.click()
  } finally {
    a.remove()
  }
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
}
