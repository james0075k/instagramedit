import { describe, it, expect } from 'vitest';
import {
  coverRect, zoomFocus, insetRect, landingFromPointer, defaultLanding,
  EXPORT_PRESETS, BITRATE, INSET_SCALE,
} from '../../src/render/geometry';

describe('coverRect', () => {
  it('crops wide sources horizontally', () => {
    const r = coverRect(4000, 1000, 1600, 1200);
    expect(r.sh).toBe(1000);
    expect(r.sw).toBeCloseTo(1333.33, 1);
    expect(r.sx).toBeCloseTo(1333.33, 1);
    expect(r.sy).toBe(0);
  });
  it('crops tall sources vertically', () => {
    const r = coverRect(1000, 10000, 1200, 1600);
    expect(r.sw).toBe(1000);
    expect(r.sx).toBe(0);
    expect(r.sy).toBeCloseTo((10000 - r.sh) / 2, 9);
  });
});

describe('insetRect', () => {
  it('places corners', () => {
    const o = insetRect({ x: 0, y: 0 }, 1600, 1200);
    expect(o.x).toBe(0);
    expect(o.y).toBe(0);
    expect(o.w).toBeCloseTo(224, 9);
    expect(o.h).toBeCloseTo(168, 9);
    const r = insetRect({ x: 100, y: 100 }, 1600, 1200);
    expect(r.x + r.w).toBeCloseTo(1600, 9);
    expect(r.y + r.h).toBeCloseTo(1200, 9);
  });
  it('round-trips through landingFromPointer', () => {
    const l = { x: 37, y: 62 };
    const r = insetRect(l, 1600, 1200);
    const back = landingFromPointer(r.x + r.w / 2, r.y + r.h / 2, 1600, 1200);
    expect(back.x).toBeCloseTo(l.x, 9);
    expect(back.y).toBeCloseTo(l.y, 9);
  });
  it('clamps pointer outside frame', () => {
    expect(landingFromPointer(-500, -500, 1600, 1200)).toEqual({ x: 0, y: 0 });
    expect(landingFromPointer(9999, 9999, 1600, 1200)).toEqual({ x: 100, y: 100 });
  });
});

describe('zoomFocus', () => {
  it('maps the frame onto the inset rect', () => {
    const l = { x: 30, y: 70 };
    const { fx, fy } = zoomFocus(l, 1600, 1200);
    const r = insetRect(l, 1600, 1200);
    // point 0,0 scaled about focus by INSET_SCALE
    expect(fx + (0 - fx) * INSET_SCALE).toBeCloseTo(r.x, 9);
    expect(fy + (0 - fy) * INSET_SCALE).toBeCloseTo(r.y, 9);
    expect(fx + (1600 - fx) * INSET_SCALE).toBeCloseTo(r.x + r.w, 9);
  });
});

describe('defaultLanding', () => {
  it('cycles', () => {
    expect(defaultLanding(0)).toEqual({ x: 86, y: 82 });
    expect(defaultLanding(4)).toEqual(defaultLanding(0));
    expect(defaultLanding(3)).toEqual({ x: 16, y: 20 });
  });
});

describe('export presets', () => {
  it('are even-sized with correct aspect', () => {
    for (const q of ['hd', '4k'] as const) {
      for (const f of ['horizontal', 'vertical'] as const) {
        const { width, height } = EXPORT_PRESETS[q][f];
        expect(width % 2).toBe(0);
        expect(height % 2).toBe(0);
        const target = f === 'horizontal' ? 4 / 3 : 3 / 4;
        expect(Math.abs(width / height / target - 1)).toBeLessThan(0.005);
      }
    }
    expect(EXPORT_PRESETS.hd.horizontal).toEqual({ width: 1600, height: 1200 });
    expect(EXPORT_PRESETS['4k'].vertical).toEqual({ width: 2160, height: 2880 });
    expect(BITRATE).toEqual({ hd: 12_000_000, '4k': 35_000_000 });
  });
});
