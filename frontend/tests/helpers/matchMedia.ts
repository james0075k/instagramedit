type Listener = (e: MediaQueryListEvent) => void

export interface MockMediaQuery {
  setMatches(matches: boolean): void
  restore(): void
}

/** Installs a controllable window.matchMedia for '(prefers-color-scheme: dark)' and reduced motion. */
export function mockMatchMedia(initialDark: boolean): MockMediaQuery {
  const original = window.matchMedia
  let dark = initialDark
  const listeners = new Set<Listener>()

  window.matchMedia = ((query: string) => {
    const isDark = query.includes('prefers-color-scheme: dark')
    const mql = {
      get matches() {
        return isDark ? dark : false
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, fn: Listener) => {
        if (isDark) listeners.add(fn)
      },
      removeEventListener: (_type: string, fn: Listener) => {
        listeners.delete(fn)
      },
      addListener: (fn: Listener) => {
        if (isDark) listeners.add(fn)
      },
      removeListener: (fn: Listener) => {
        listeners.delete(fn)
      },
      dispatchEvent: () => true,
    }
    return mql as unknown as MediaQueryList
  }) as typeof window.matchMedia

  return {
    setMatches(matches: boolean) {
      dark = matches
      for (const fn of listeners) fn({ matches } as MediaQueryListEvent)
    },
    restore() {
      window.matchMedia = original
    },
  }
}
