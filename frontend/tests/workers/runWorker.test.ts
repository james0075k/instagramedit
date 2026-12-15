import { describe, expect, it, vi } from 'vitest'
import { runWorker, type WorkerLike } from '../../src/workers/runWorker'

class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  posted: unknown[] = []
  terminate = vi.fn()
  private reply: (msg: unknown, w: FakeWorker) => void
  constructor(reply: (msg: unknown, w: FakeWorker) => void) {
    this.reply = reply
  }
  postMessage(msg: unknown) {
    this.posted.push(msg)
    this.reply(msg, this)
  }
}

describe('runWorker', () => {
  it('posts the message and resolves with the reply, then terminates the worker', async () => {
    const w = new FakeWorker((msg, self) => queueMicrotask(() => self.onmessage?.({ data: { echo: msg } } as MessageEvent)))
    await expect(runWorker(() => w, { a: 1 }, 1000)).resolves.toEqual({ echo: { a: 1 } })
    expect(w.posted).toEqual([{ a: 1 }])
    expect(w.terminate).toHaveBeenCalled()
  })

  it('resolves null when the worker cannot be created', async () => {
    await expect(
      runWorker(() => {
        throw new Error('no workers')
      }, {}, 1000),
    ).resolves.toBeNull()
  })

  it('resolves null when the factory gives no worker', async () => {
    await expect(runWorker(() => null, {}, 1000)).resolves.toBeNull()
  })

  it('resolves null and terminates when the worker errors', async () => {
    const w = new FakeWorker((_m, self) => queueMicrotask(() => self.onerror?.(new Event('error') as ErrorEvent)))
    await expect(runWorker(() => w, {}, 1000)).resolves.toBeNull()
    expect(w.terminate).toHaveBeenCalled()
  })

  it('resolves null when the worker replies null (it could not do the job)', async () => {
    const w = new FakeWorker((_m, self) => queueMicrotask(() => self.onmessage?.({ data: null } as MessageEvent)))
    await expect(runWorker(() => w, {}, 1000)).resolves.toBeNull()
  })

  it('resolves null and terminates when the worker does not answer in time', async () => {
    vi.useFakeTimers()
    try {
      const w = new FakeWorker(() => undefined)
      const result = runWorker(() => w, {}, 500)
      await vi.advanceTimersByTimeAsync(500)
      await expect(result).resolves.toBeNull()
      expect(w.terminate).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
