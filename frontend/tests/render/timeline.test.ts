import { describe, it, expect } from 'vitest';
import { easeInOutCubic } from '../../src/render/easing';
import { totalDurationMs, frameAt, photoSettledAtMs } from '../../src/render/timeline';

describe('easeInOutCubic', () => {
  it('hits endpoints and midpoint', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
  });
  it('is monotonic', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe('totalDurationMs', () => {
  it('computes durations', () => {
    expect(totalDurationMs(10, 1)).toBe(10200);
    expect(totalDurationMs(50, 1)).toBe(48200);
    expect(totalDurationMs(10, 2)).toBe(20400);
    expect(totalDurationMs(10, 5)).toBe(20400);
    expect(totalDurationMs(2, 1)).toBe(2600);
    expect(totalDurationMs(1, 1)).toBe(2100);
    expect(totalDurationMs(0, 1)).toBe(0);
  });
});

describe('frameAt', () => {
  it('handles holds and transitions', () => {
    expect(frameAt(0, 10, 1)).toEqual({ index: 0, progress: 1 });
    const mid = frameAt(900 + 250, 10, 1);
    expect(mid.index).toBe(1);
    expect(mid.progress).toBeCloseTo(0.5, 9);
    expect(frameAt(900 + 500, 10, 1)).toEqual({ index: 1, progress: 1 });
    expect(frameAt(1e9, 10, 1)).toEqual({ index: 9, progress: 1 });
    expect(frameAt(-5, 10, 1).index).toBe(0);
  });
  it('scales with durationScale', () => {
    const f = frameAt((900 + 250) * 2, 10, 2);
    expect(f.index).toBe(1);
    expect(f.progress).toBeCloseTo(0.5, 9);
  });
  it('handles tiny counts', () => {
    expect(frameAt(100, 1, 1)).toEqual({ index: 0, progress: 1 });
    expect(frameAt(100, 0, 1)).toEqual({ index: 0, progress: 1 });
  });
});

describe('photoSettledAtMs', () => {
  it('returns zoom-in end times', () => {
    expect(photoSettledAtMs(0, 10, 1)).toBe(0);
    expect(photoSettledAtMs(1, 10, 1)).toBe(1400);
    expect(photoSettledAtMs(2, 10, 1)).toBe(2350);
  });
});
