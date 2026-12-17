import { countVisit, getStats, type Stats } from './api/client'

/** Set once this browser has been counted, so a returning visitor is never counted twice. */
const COUNTED_KEY = 'ppu:counted'

function counted(): boolean {
  try {
    return localStorage.getItem(COUNTED_KEY) === '1'
  } catch {
    return true // No storage (private mode): never count, or every reload would add a user.
  }
}

function markCounted(): void {
  try {
    localStorage.setItem(COUNTED_KEY, '1')
  } catch {
    // Ignore.
  }
}

/** "1 person has used this · 12 videos made", or null while there is nothing to show. */
export function statsLine(stats: Stats, locale?: string): string | null {
  if (stats.users <= 0) return null
  const fmt = new Intl.NumberFormat(locale)
  const people = stats.users === 1 ? '1 person has used this' : `${fmt.format(stats.users)} people have used this`
  if (stats.videosCreated <= 0) return people
  const videos = stats.videosCreated === 1 ? '1 video made' : `${fmt.format(stats.videosCreated)} videos made`
  return `${people} · ${videos}`
}

/**
 * Fills the user count line in the page footer. A first visit is counted
 * (automated browsers are not), then the counts are shown; any failure leaves
 * the line hidden.
 */
export async function showFooterStats(doc: Document = document): Promise<void> {
  const el = doc.querySelector<HTMLElement>('[data-site-stats]')
  if (!el) return
  let stats: Stats | null = null
  if (!counted() && !navigator.webdriver) {
    stats = await countVisit()
    if (stats) markCounted()
  }
  stats ??= await getStats()
  const line = stats && statsLine(stats)
  if (!line) return
  el.textContent = line
  el.hidden = false
}
