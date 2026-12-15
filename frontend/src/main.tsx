import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/geist'
import './styles/global.css'
import './styles/content.css'

// The static hero in index.html is the first and largest paint. The React app (a separate chunk) is
// fetched and mounted only after that paint, so it never delays first contentful paint.
// rAF does not fire in hidden tabs, so a timer races it; whichever fires first starts the app (once).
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
requestAnimationFrame(start)
setTimeout(start, 200)
