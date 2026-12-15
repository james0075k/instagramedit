import { describe, it, expect } from 'vitest';
import { renderFrame, HIGHLIGHT_COLOR, type ImageSourceFn, type RenderOptions } from '../../src/render/renderer';
import { INSET_SCALE, insetRect } from '../../src/render/geometry';
import type { Landing } from '../../src/types';
import { RecordingContext, applyMatrix, fakeImage, type FakeImage } from '../helpers/recordingContext';

const W = 1600;
const H = 1200;

const opts: RenderOptions = { textLeft: '', textRight: '', fontFamily: 'Geist Variable' };

function makePhotos(n: number, landing: Landing = { x: 80, y: 70 }): { landing: Landing }[] {
  return Array.from({ length: n }, () => ({ landing: { ...landing } }));
}

type Req = { index: number; scale: number };

function makeSource(
  dims: (i: number) => [number, number] = () => [1600, 1200],
): { fn: ImageSourceFn; requests: Req[] } {
  const requests: Req[] = [];
  const fn = ((index: number, onScreenScale: number) => {
    requests.push({ index, scale: onScreenScale });
    const [w, h] = dims(index);
    return fakeImage(w, h, String(index));
  }) as unknown as ImageSourceFn;
  return { fn, requests };
}

const tagOf = (img: FakeImage): number => Number(img.tag);

describe('renderFrame', () => {
  it('draws settled layers outer first with accumulated scales', () => {
    const ctx = new RecordingContext();
    const { fn } = makeSource();
    renderFrame(ctx.asContext(), W, H, makePhotos(3), fn, { index: 2, progress: 1 }, opts);
    const draws = ctx.draws();
    expect(draws.map((d) => tagOf(d.image))).toEqual([2, 1, 0]);
    expect(draws[0].scale).toBeCloseTo(1, 9);
    expect(draws[1].scale).toBeCloseTo(0.14, 9);
    expect(draws[2].scale).toBeCloseTo(0.0196, 9);
    expect(ctx.depth).toBe(0);
  });

  it('stops recursing once a layer would be under 1.5px wide', () => {
    const ctx = new RecordingContext();
    const { fn } = makeSource();
    expect(() =>
      renderFrame(ctx.asContext(), W, H, makePhotos(50), fn, { index: 49, progress: 1 }, opts),
    ).not.toThrow();
    const draws = ctx.draws();
    expect(draws.length).toBeLessThanOrEqual(4);
    expect(draws.length).toBeGreaterThanOrEqual(3);
    for (const d of draws) expect(W * d.scale).toBeGreaterThanOrEqual(1.5);
    expect(ctx.depth).toBe(0);
  });

  it('at progress 0 maps the previous inset exactly onto the frame', () => {
    const ctx = new RecordingContext();
    const { fn } = makeSource();
    const landing = { x: 30, y: 65 };
    renderFrame(ctx.asContext(), W, H, makePhotos(2, landing), fn, { index: 1, progress: 0 }, opts);
    const draws = ctx.draws();
    const inner = draws.find((d) => tagOf(d.image) === 0)!;
    expect(inner.scale).toBeCloseTo(1, 6);
    const tl = applyMatrix(inner.matrix, 0, 0);
    const br = applyMatrix(inner.matrix, W, H);
    expect(tl.x).toBeCloseTo(0, 6);
    expect(tl.y).toBeCloseTo(0, 6);
    expect(br.x).toBeCloseTo(W, 6);
    expect(br.y).toBeCloseTo(H, 6);
    const outer = draws.find((d) => tagOf(d.image) === 1)!;
    expect(outer.scale).toBeCloseTo(1 / INSET_SCALE, 6);
  });

  it('zooms in log space mid-transition', () => {
    const ctx = new RecordingContext();
    const { fn } = makeSource();
    renderFrame(ctx.asContext(), W, H, makePhotos(2), fn, { index: 1, progress: 0.5 }, opts);
    const outer = ctx.draws()[0];
    expect(outer.scale).toBeCloseTo((1 / INSET_SCALE) ** 0.5, 6);
  });

  it('passes on-screen scale to getImage', () => {
    const settled = makeSource();
    renderFrame(new RecordingContext().asContext(), W, H, makePhotos(3), settled.fn, { index: 2, progress: 1 }, opts);
    expect(settled.requests[0]).toEqual({ index: 2, scale: 1 });
    expect(settled.requests[1].index).toBe(1);
    expect(settled.requests[1].scale).toBeCloseTo(0.14, 9);

    const zooming = makeSource();
    renderFrame(new RecordingContext().asContext(), W, H, makePhotos(2), zooming.fn, { index: 1, progress: 0 }, opts);
    const layer0 = zooming.requests.find((r) => r.index === 0)!;
    expect(layer0.scale).toBeGreaterThan(0.9);
  });

  it('cover-crops a panorama without distortion', () => {
    const ctx = new RecordingContext();
    const { fn } = makeSource(() => [10000, 1000]);
    renderFrame(ctx.asContext(), W, H, makePhotos(1), fn, { index: 0, progress: 1 }, opts);
    const d = ctx.draws()[0];
    const [sx, sy, sw, sh, dx, dy, dw, dh] = d.args;
    expect(d.args).toHaveLength(8);
    expect(sw / sh).toBeCloseTo(W / H, 9);
    expect(sx).toBeCloseTo((10000 - sw) / 2, 6);
    expect(sy).toBe(0);
    expect([dx, dy, dw, dh]).toEqual([0, 0, W, H]);
  });

  it('draws text only when non-empty, in the given font, untransformed', () => {
    const none = new RecordingContext();
    renderFrame(none.asContext(), W, H, makePhotos(2), makeSource().fn, { index: 1, progress: 0.3 }, opts);
    expect(none.texts()).toHaveLength(0);

    const left = new RecordingContext();
    renderFrame(
      left.asContext(), W, H, makePhotos(2), makeSource().fn, { index: 1, progress: 0.3 },
      { ...opts, textLeft: 'Summer', textRight: '' },
    );
    const lt = left.texts();
    expect(lt).toHaveLength(1);
    expect(lt[0].args[0]).toBe('Summer');
    expect(lt[0].font).toContain('Geist Variable');
    expect(lt[0].font).toBe(`${Math.round(H * 0.06)}px "Geist Variable"`);
    expect(lt[0].scale).toBe(1);
    expect(lt[0].args[1]).toBeCloseTo(W * 0.04, 6);

    const both = new RecordingContext();
    renderFrame(
      both.asContext(), W, H, makePhotos(2), makeSource().fn, { index: 1, progress: 1 },
      { ...opts, textLeft: 'A', textRight: 'B', fontFamily: '"Geist Variable", sans-serif' },
    );
    const bt = both.texts();
    expect(bt.map((t) => t.args[0])).toEqual(['A', 'B']);
    expect(bt[0].font).toBe(`${Math.round(H * 0.06)}px "Geist Variable", sans-serif`);
    expect(bt[1].args[1]).toBeCloseTo(W - W * 0.04, 6);
  });

  it('draws the accent outline only when highlightIndex is the previous photo', () => {
    const accent = (ctx: RecordingContext) =>
      ctx.strokes().filter((s) => s.strokeStyle === HIGHLIGHT_COLOR);

    const plain = new RecordingContext();
    renderFrame(plain.asContext(), W, H, makePhotos(3), makeSource().fn, { index: 2, progress: 1 }, opts);
    expect(accent(plain)).toHaveLength(0);

    const wrong = new RecordingContext();
    renderFrame(
      wrong.asContext(), W, H, makePhotos(3), makeSource().fn, { index: 2, progress: 1 },
      { ...opts, highlightIndex: 0 },
    );
    expect(accent(wrong)).toHaveLength(0);

    const hit = new RecordingContext();
    const photos = makePhotos(3);
    renderFrame(
      hit.asContext(), W, H, photos, makeSource().fn, { index: 2, progress: 1 },
      { ...opts, highlightIndex: 1 },
    );
    const s = accent(hit);
    expect(s).toHaveLength(1);
    expect(s[0].lineWidth * s[0].scale).toBeCloseTo(2, 6);
    const r = insetRect(photos[1].landing, W, H);
    const [x, y, w, h] = s[0].args;
    // Outline surrounds the inset rect.
    expect(x).toBeLessThanOrEqual(r.x);
    expect(y).toBeLessThanOrEqual(r.y);
    expect(x + w).toBeGreaterThanOrEqual(r.x + r.w);
    expect(y + h).toBeGreaterThanOrEqual(r.y + r.h);
  });

  it('resets transform first and sets high smoothing quality', () => {
    const ctx = new RecordingContext();
    ctx.translate(500, 500);
    ctx.scale(3, 3);
    renderFrame(ctx.asContext(), W, H, makePhotos(1), makeSource().fn, { index: 0, progress: 1 }, opts);
    expect(ctx.draws()[0].scale).toBe(1);
    expect(ctx.draws()[0].matrix.e).toBe(0);
    expect(ctx.imageSmoothingQuality).toBe('high');
  });
});
