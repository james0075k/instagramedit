// Answers "can this device encode H.264 at this size and bitrate?" off the main thread: in Chrome the
// encoder check can block the page for a long moment. Replies null when this worker has no
// VideoEncoder, so the page checks for itself.
import { canEncodeVideo } from 'mediabunny'

self.onmessage = async (event: MessageEvent<{ width: number; height: number; bitrate: number }>) => {
  if (typeof VideoEncoder === 'undefined') {
    self.postMessage(null)
    return
  }
  const { width, height, bitrate } = event.data
  let ok = false
  try {
    ok = await canEncodeVideo('avc', { width, height, bitrate })
  } catch {
    ok = false
  }
  self.postMessage(ok)
}
