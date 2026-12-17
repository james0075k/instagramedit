import { describe, it, expect } from 'vitest';
import { easeInOutCubic, smoothstep } from '../../src/render/easing';
import {
  CAMERA_NUDGES, PAUSE_MS, TRANSITION_MS, TRANSITION_STEPS,
  totalDurationMs, frameAt, photoSettledAtMs, holdsFor, holdWindow, clipTimeAt, itemHolds,
} from '../../src/render/timeline';

describe('easing', () => {
  it('hits endpoints and midpoint', () => {
    for (const f of [easeInOutCubic, smoothstep]) {
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      expect(f(0.5)).toBe(0.5);
    }
  });
  it('is monotonic', () => {
    for (const f of [easeInOutCubic, smoothstep]) {
      let prev = -1;
      for (let i = 0; i <= 100; i++) {
        const v = f(i / 100);
        expect(v).toBeGreaterThanOrEqual(prev);
        prev = v;
      }
    }
  });
});

describe('totalDurationMs', () => {
  it('is a pause per photo plus alternating 1215 / 1350 ms transitions', () => {
    expect(totalDurationMs(2, 1)).toBe(2 * 180 + 1215);
    expect(totalDurationMs(3, 1)).toBe(3 * 180 + 1215 + 1350);
    expect(totalDurationMs(10, 1)).toBe(10 * 180 + 5 * 1215 + 4 * 1350);
    expect(totalDurationMs(10, 2)).toBe(2 * totalDurationMs(10, 1));
    expect(totalDurationMs(10, 5)).toBe(2 * totalDurationMs(10, 1));
    expect(totalDurationMs(1, 1)).toBeGreaterThan(0);
    expect(totalDurationMs(0, 1)).toBe(0);
  });
});

describe('frameAt', () => {
  it('holds each photo full-screen for the pause', () => {
    expect(frameAt(0, 10, 1)).toEqual({ index: 0, progress: 1 });
    expect(frameAt(PAUSE_MS - 1, 10, 1)).toEqual({ index: 0, progress: 1 });
    expect(frameAt(1e9, 10, 1)).toEqual({ index: 9, progress: 1 });
    expect(frameAt(-5, 10, 1).index).toBe(0);
  });

  it('starts the zoom-out on the previous scene, exactly', () => {
    expect(frameAt(PAUSE_MS, 10, 1)).toEqual({ index: 1, progress: 0 });
  });

  it('moves in held stop-motion steps, eased with a smoothstep', () => {
    const len = TRANSITION_MS[0];
    const stepMs = len / TRANSITION_STEPS;
    const values = new Set<number>();
    for (let t = PAUSE_MS; t < PAUSE_MS + len; t += 5) values.add(frameAt(t, 10, 1).progress);
    expect(values.size).toBe(TRANSITION_STEPS);
    // Within one step the frame does not change.
    const a = frameAt(PAUSE_MS + 3 * stepMs + 1, 10, 1);
    const b = frameAt(PAUSE_MS + 4 * stepMs - 1, 10, 1);
    expect(a).toEqual(b);
    expect(a.progress).toBeCloseTo(smoothstep(3 / TRANSITION_STEPS), 9);
    expect(a.nudge).toBeDefined();
  });

  it('nudges the camera only on the in-between steps', () => {
    for (let t = PAUSE_MS; t < PAUSE_MS + TRANSITION_MS[0]; t += 7) {
      const f = frameAt(t, 10, 1);
      if (f.progress === 0) expect(f.nudge).toBeUndefined();
      else expect(CAMERA_NUDGES).toContainEqual(f.nudge);
    }
  });

  it('lands each photo where photoSettledAtMs says', () => {
    for (const i of [1, 2, 5]) {
      expect(frameAt(photoSettledAtMs(i, 10, 1), 10, 1)).toEqual({ index: i, progress: 1 });
    }
  });

  it('scales with durationScale', () => {
    expect(frameAt((PAUSE_MS + 500) * 2, 10, 2)).toEqual(frameAt(PAUSE_MS + 500, 10, 1));
  });

  it('handles tiny counts', () => {
    expect(frameAt(100, 1, 1)).toEqual({ index: 0, progress: 1 });
    expect(frameAt(100, 0, 1)).toEqual({ index: 0, progress: 1 });
  });
});

describe('photoSettledAtMs', () => {
  it('returns landing end times', () => {
    expect(photoSettledAtMs(0, 10, 1)).toBe(0);
    expect(photoSettledAtMs(1, 10, 1)).toBe(180 + 1215);
    expect(photoSettledAtMs(2, 10, 1)).toBe(2 * 180 + 1215 + 1350);
    expect(photoSettledAtMs(1, 10, 2)).toBe(2 * (180 + 1215));
  });
});

describe('timeline with video clips', () => {
  // photo, 3 s clip, photo
  const holds = holdsFor([{}, { clipMs: 3000 }, {}], 1);

  it('holds a clip for its length at real speed, whatever the duration scale', () => {
    expect(holds).toEqual([180, 3000, 180]);
    expect(holdsFor([{ clipMs: 3000 }, {}], 2)).toEqual([3000, 360]);
    expect(totalDurationMs(holds, 1)).toBe(180 + 3000 + 180 + 1215 + 1350);
  });

  it('matches the photo-only timeline when there are no clips', () => {
    const h = holdsFor([{}, {}, {}], 1.5);
    expect(totalDurationMs(h, 1.5)).toBe(totalDurationMs(3, 1.5));
    expect(frameAt(1234, h, 1.5)).toEqual(frameAt(1234, 3, 1.5));
    expect(photoSettledAtMs(2, h, 1.5)).toBe(photoSettledAtMs(2, 3, 1.5));
  });

  it('places the clip hold after its zoom-in, and reports the clip time', () => {
    const w = holdWindow(1, holds, 1);
    expect(w).toEqual({ start: 180 + 1215, end: 180 + 1215 + 3000 });
    expect(frameAt(w.start + 10, holds, 1)).toEqual({ index: 1, progress: 1 });
    expect(frameAt(w.end - 1, holds, 1)).toEqual({ index: 1, progress: 1 });
    expect(clipTimeAt(0, 1, holds, 1)).toBe(0);
    expect(clipTimeAt(w.start + 1200, 1, holds, 1)).toBe(1200);
    expect(clipTimeAt(1e9, 1, holds, 1)).toBe(3000);
  });

  it('itemHolds reads clip lengths from editor items', () => {
    expect(itemHolds([{}, { clip: { clipMs: 2500 } }], 1)).toEqual([180, 2500]);
  });
});

