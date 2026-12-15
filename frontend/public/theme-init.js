// Runs before first paint so the stored theme applies without a flash.
// Keep in sync with src/theme/useTheme.ts (storage key 'ppu:theme').
;(function () {
  var choice = 'system'
  try {
    var stored = window.localStorage.getItem('ppu:theme')
    if (stored === 'light' || stored === 'dark' || stored === 'system') choice = stored
  } catch (e) {
    // Storage unavailable (for example Safari private mode): fall back to system.
  }
  var resolved = choice
  if (choice === 'system') {
    var dark = false
    try {
      dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    } catch (e) {
      dark = false
    }
    resolved = dark ? 'dark' : 'light'
  }
  document.documentElement.dataset.theme = resolved
})()
