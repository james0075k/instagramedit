import { describe, it, expect } from 'vitest';
import { renderFrame, layoutCaptions, DEFAULT_TEXT_POS, HIGHLIGHT_COLOR, type ImageSourceFn, type RenderOptions } from '../../src/render/renderer';
import { INSET_SCALE, insetRect, zoomFocus } from '../../src/render/geometry';
import type { Landing } from '../../src/types';
import { RecordingContext, applyMatrix, fakeImage, type FakeImage } from '../helpers/recordingContext';

const W = 1600;
const H = 1200;

const opts: RenderOptions = { textLeft: '', textRight: '', fontFamily: 'Geist Variable' };

// Each photo gets a distinct landing unless one is given, so an off-by-one in
// which photo's landing is used would be caught.
function makePhotos(n: number, landing?: Landing): { landing: Landing }[] {
  return Array.from({ length: n }, (_, i) => ({
    landing: landing ? { ...landing } : { x: (i * 37 + 10) % 100, y: (i * 53 + 20) % 100 },
  }));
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
    expect(draws[1].scale).toBeCloseTo(0.12, 9);
    expect(draws[2].scale).toBeCloseTo(0.0144, 9);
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
    expect(settled.requests[1].scale).toBeCloseTo(0.12, 9);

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

  it('draws text only when non-empty, in the given font and weight, centred in the middle by default', () => {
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
    expect(lt[0].font).toBe(`400 ${Math.round(H * 0.06)}px "Geist Variable"`);
    expect(lt[0].textAlign).toBe('center');
    expect(lt[0].scale).toBe(1);
    expect(lt[0].args[1]).toBeCloseTo(W * (DEFAULT_TEXT_POS.left.x / 100), 6);
    expect(lt[0].args[2]).toBeCloseTo(H * (DEFAULT_TEXT_POS.left.y / 100), 6);

    const both = new RecordingContext();
    renderFrame(
      both.asContext(), W, H, makePhotos(2), makeSource().fn, { index: 1, progress: 1 },
      { ...opts, textLeft: 'A', textRight: 'B', fontFamily: '"Geist Variable", sans-serif', fontWeight: 800 },
    );
    const bt = both.texts();
    expect(bt.map((t) => t.args[0])).toEqual(['A', 'B']);
    expect(bt[0].font).toBe(`800 ${Math.round(H * 0.06)}px "Geist Variable", sans-serif`);
    // Stacked: same centre line, second below the first.
    expect(bt[1].args[1]).toBeCloseTo(bt[0].args[1], 6);
    expect(bt[1].args[2]).toBeGreaterThan(bt[0].args[2]);
  });

  it('places captions at their positions and size, kept inside the frame', () => {
    const ctx = new RecordingContext();
    renderFrame(
      ctx.asContext(), W, H, makePhotos(2), makeSource().fn, { index: 1, progress: 1 },
      { ...opts, textLeft: 'Top', textRight: 'Corner', textScale: 2, textPos: { left: { x: 30, y: 20 }, right: { x: 100, y: 100 } } },
    );
    const [l, r] = ctx.texts();
    expect(parseFloat(l.font.split(' ')[1])).toBe(Math.round(H * 0.12));
    expect(l.args[1]).toBeCloseTo(W * 0.3, 6);
    expect(l.args[2]).toBeCloseTo(H * 0.2, 6);
    // 'Corner' at 144px is 6 * 72 = 432px wide: its right edge stops at the padding.
    const size = Math.round(H * 0.12);
    expect(r.args[1] + (6 * size * 0.5) / 2).toBeCloseTo(W - W * 0.04, 6);
    expect(r.args[2] + size / 2).toBeCloseTo(H - W * 0.04, 6);
  });

  it('shrinks long captions to fit the frame width, never below 3% of H', () => {
    const VW = 1200;
    const VH = 1600;
    const ctx = new RecordingContext();
    renderFrame(
      ctx.asContext(), VW, VH, makePhotos(2), makeSource().fn, { index: 1, progress: 1 },
      { ...opts, textLeft: 'x'.repeat(40), textRight: 'm'.repeat(30) },
    );
    const [l, r] = ctx.texts();
    const px = (t: { font: string }) => parseFloat(t.font.split(' ')[1]);
    const maxW = VW * 0.92;
    // 40 chars at 0.5 em fit at 55.2px: between the floor (48px) and the default (96px).
    expect(px(l)).toBeLessThan(Math.round(VH * 0.06));
    expect(px(l)).toBeGreaterThanOrEqual(Math.round(VH * 0.03));
    expect(40 * px(l) * 0.5).toBeLessThanOrEqual(maxW + 1e-6);
    expect(px(r)).toBeLessThan(Math.round(VH * 0.06));
    for (const t of [l, r]) expect(t.maxWidth!).toBeLessThanOrEqual(maxW + 1e-6);
  });

  it('layoutCaptions reports the boxes the renderer draws', () => {
    const ctx = new RecordingContext();
    const boxes = layoutCaptions(ctx.asContext(), W, H, { ...opts, textLeft: 'Hi', textRight: '' });
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toMatchObject({ key: 'left', text: 'Hi', size: Math.round(H * 0.06) });
    expect(boxes[0].w).toBeCloseTo(2 * Math.round(H * 0.06) * 0.5, 6);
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
  it('places each inset at insetRect of the previous photo (distinct landings)', () => {
    const ctx = new RecordingContext();
    const photos = makePhotos(3);
    expect(photos[0].landing).not.toEqual(photos[1].landing);
    renderFrame(ctx.asContext(), W, H, photos, makeSource().fn, { index: 2, progress: 1 }, opts);
    const r1 = insetRect(photos[1].landing, W, H);
    const r0 = insetRect(photos[0].landing, W, H);
    expect(ctx.translates()).toEqual([[r1.x, r1.y], [r0.x, r0.y]]);
    const [, d1, d0] = ctx.draws();
    expect(d1.matrix.e).toBeCloseTo(r1.x, 9);
    expect(d1.matrix.f).toBeCloseTo(r1.y, 9);
    expect(d0.matrix.e).toBeCloseTo(r1.x + INSET_SCALE * r0.x, 9);
    expect(d0.matrix.f).toBeCloseTo(r1.y + INSET_SCALE * r0.y, 9);
  });

  it('focuses the camera on the landing of photos[index-1]', () => {
    const ctx = new RecordingContext();
    const photos = makePhotos(3);
    renderFrame(ctx.asContext(), W, H, photos, makeSource().fn, { index: 2, progress: 0.4 }, opts);
    const { fx, fy } = zoomFocus(photos[1].landing, W, H);
    const t = ctx.translates();
    // Scaling about the landing focus: translate by focus * (1 - zoom).
    const k = (1 / INSET_SCALE) ** 0.6;
    expect(t[0][0]).toBeCloseTo(fx * (1 - k), 9);
    expect(t[0][1]).toBeCloseTo(fy * (1 - k), 9);
    const r1 = insetRect(photos[1].landing, W, H);
    expect(t[1]).toEqual([r1.x, r1.y]);
  });

  it('applies a stop-motion nudge to zoom and position, never showing the frame edge', () => {
    const plain = new RecordingContext();
    const photos = makePhotos(2, { x: 50, y: 50 });
    renderFrame(plain.asContext(), W, H, photos, makeSource().fn, { index: 1, progress: 0.5 }, opts);
    const nudged = new RecordingContext();
    renderFrame(nudged.asContext(), W, H, photos, makeSource().fn, { index: 1, progress: 0.5, nudge: [0.03, 0.009, -0.005] }, opts);
    const a = plain.draws()[0];
    const b = nudged.draws()[0];
    expect(b.scale).toBeCloseTo(a.scale * 1.03, 9);
    expect(b.matrix.e).not.toBeCloseTo(a.matrix.e, 3);
    // Corner-pinned landing: the pan is clamped so the photo still covers the frame.
    const corner = new RecordingContext();
    renderFrame(corner.asContext(), W, H, makePhotos(2, { x: 0, y: 0 }), makeSource().fn, { index: 1, progress: 0.5, nudge: [0, 0.009, -0.005] }, opts);
    const c = corner.draws()[0];
    expect(c.matrix.e).toBeLessThanOrEqual(0);
    expect(c.matrix.f).toBeLessThanOrEqual(0);
  });

  it('draws insets with no print border and no drop shadow (no frame)', () => {
    for (const progress of [0, 0.5, 1]) {
      const ctx = new RecordingContext();
      renderFrame(ctx.asContext(), W, H, makePhotos(4), makeSource().fn, { index: 3, progress }, opts);
      // The only fill is the black clear; nothing white is painted behind an inset.
      const fills = ctx.fills();
      expect(fills).toHaveLength(1);
      expect(fills[0].fillStyle).toBe('#000');
      expect(fills[0].args).toEqual([0, 0, W, H]);
      for (const f of fills) expect(f.shadowBlur).toBe(0);
      // Every photo layer is drawn without a shadow.
      const draws = ctx.draws();
      expect(draws.length).toBeGreaterThan(1);
      for (const d of draws) expect(d.shadowBlur).toBe(0);
    }
  });

  it('restores the save stack when getImage throws', () => {
    const ctx = new RecordingContext();
    let calls = 0;
    const throwing = ((_i: number, _s: number) => {
      calls += 1;
      if (calls === 3) throw new Error('decode failed');
      return fakeImage(1600, 1200);
    }) as unknown as ImageSourceFn;
    expect(() =>
      renderFrame(ctx.asContext(), W, H, makePhotos(3), throwing, { index: 2, progress: 0.5 }, opts),
    ).toThrow('decode failed');
    expect(ctx.depth).toBe(0);
  });
});
