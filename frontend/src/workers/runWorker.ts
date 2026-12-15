/** The part of a dedicated Worker that runWorker uses (a test can pass a fake). */
export interface WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage(message: unknown): void
  terminate(): void
}

/**
 * Runs one job in a fresh worker so heavy work stays off the main thread.
 * Resolves with the worker's reply, or null if no worker could run it (none available, an error,
 * a null reply or no answer within `timeoutMs`); the caller then does the job itself.
 * The worker is terminated once it has answered.
 */
export function runWorker<T>(create: () => WorkerLike | null, message: unknown, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let worker: WorkerLike | null
    try {
      worker = create()
    } catch {
      worker = null
    }
    if (!worker) {
      resolve(null)
      return
    }
    const w = worker
    let done = false
    const finish = (value: T | null) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      w.onmessage = null
      w.onerror = null
      w.terminate()
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    w.onmessage = (event) => finish((event.data ?? null) as T | null)
    w.onerror = () => finish(null)
    try {
      w.postMessage(message)
    } catch {
      finish(null)
    }
  })
}
