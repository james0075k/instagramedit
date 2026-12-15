import { z } from 'zod'
import { MAX_PHOTOS } from './config'

export type EventType = 'video_created' | 'follow_click' | 'upload'
export type TrackEvent = {
  type: EventType
  photos?: number
  format?: 'horizontal' | 'vertical'
}

const eventSchema = z
  .object({
    type: z.enum(['video_created', 'follow_click', 'upload']),
    photos: z.number().int().min(1).max(MAX_PHOTOS).optional(),
    format: z.enum(['horizontal', 'vertical']).optional(),
  })
  .strict()

export function parseEvent(
  body: unknown,
): { ok: true; event: TrackEvent } | { ok: false; error: string } {
  const result = eventSchema.safeParse(body)
  if (!result.success) return { ok: false, error: 'invalid event' }
  return { ok: true, event: result.data }
}
