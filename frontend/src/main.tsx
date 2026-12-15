import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/geist'
import './styles/global.css'
import './styles/content.css'

// The static hero in index.html is the first and largest paint. The React app (a separate chunk) is
// fetched and mounted only after that paint, so it never delays first contentful paint.
requestAnimationFrame(() => {
  setTimeout(() => {
    void import('./bootstrap')
  }, 0)
})
