export type ScrollFade = 'none' | 'start' | 'end' | 'both'

/** Edges closer than this to the scroll limit count as reached (sub-pixel scroll positions). */
const TOLERANCE_PX = 2

/** Which edges of a horizontal scroller hide content, so they can fade out as a "more this way" cue. */
export function scrollFade(scrollLeft: number, clientWidth: number, scrollWidth: number): ScrollFade {
  const start = scrollLeft > TOLERANCE_PX
  const end = scrollLeft + clientWidth < scrollWidth - TOLERANCE_PX
  return start && end ? 'both' : start ? 'start' : end ? 'end' : 'none'
}
