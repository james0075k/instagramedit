import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/geist'
import './styles/global.css'
import './styles/content.css'

// The static hero in index.html is the first and largest paint. The React app (a separate chunk) is
// fetched and mounted only once that paint has reached the screen, so it never delays first contentful
// paint, and the mounted hero (same size) does not count as a later largest paint.
// The page waits for its first contentful paint however long the browser takes (a cold start can take
// longer than any fixed timer); without paint timing it waits two frames. rAF and paints do not happen
// in hidden tabs, so a hidden page starts on a timer, and a last-resort timer covers anything else.
function loadApp(retriesLeft = 1): void {
  import('./bootstrap').catch(() => {
    // Retry once (a transient network error); after that the static hero and content stay in place.
    if (retriesLeft > 0) window.setTimeout(() => loadApp(retriesLeft - 1), 1000)
  })
}

let started = false
function start(): void {
  if (started) return
  started = true
  setTimeout(() => loadApp(), 0)
}

function afterFirstPaint(callback: () => void): void {
  const fcp = () => performance.getEntriesByName('first-contentful-paint').length > 0
  if (typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes?.includes('paint')) {
    if (fcp()) {
      callback()
      return
    }
    const observer = new PerformanceObserver(() => {
      if (!fcp()) return
      observer.disconnect()
      callback()
    })
    observer.observe({ type: 'paint', buffered: true })
  } else {
    requestAnimationFrame(() => requestAnimationFrame(callback))
  }
}

afterFirstPaint(start)
if (document.visibilityState === 'hidden') setTimeout(start, 200)
else document.addEventListener('visibilitychange', () => setTimeout(start, 200), { once: true })
setTimeout(start, 3000)

// The user count in the footer: fetched once the page is idle, so it never competes with the app.
const idle = (cb: () => void): void => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 5000 })
  else setTimeout(cb, 2000)
}
idle(() => {
  void import('./footerStats').then((m) => m.showFooterStats()).catch(() => undefined)
})
