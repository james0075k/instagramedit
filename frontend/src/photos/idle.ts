/** Resolves when the browser is idle (or shortly after, where requestIdleCallback is missing). */
export function whenIdle(timeout = 1500): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout })
    else window.setTimeout(resolve, 30)
  })
}
