import type { FrameState, Landing, Photo } from '../types';
import { INSET_SCALE, coverRect, insetRect, zoomFocus } from './geometry';

/**
 * Returns the image for photo `index`. `onScreenScale` is the layer's size
 * relative to the frame (1 = full frame, camera zoom included), so callers can
 * pick a full-resolution or preview source.
 */
export type ImageSourceFn = (
  index: number,
  onScreenScale: number,
) => CanvasImageSource & { width: number; height: number };

/** Pixel size of a drawable; a <video> reports its picture size in videoWidth/videoHeight. */
export function sourceSize(img: CanvasImageSource & { width: number; height: number }): { w: number; h: number } {
  const v = img as { videoWidth?: number; videoHeight?: number };
  if (v.videoWidth && v.videoHeight) return { w: v.videoWidth, h: v.videoHeight };
  return { w: img.width, h: img.height };
}

export type RenderOptions = {
  textLeft: string;
  textRight: string;
  fontFamily: string;
  /** Font weight for the captions (default 400). */
  fontWeight?: number;
  /** Caption size multiplier, 0.5 to 2 (default 1). */
  textScale?: number;
  /** Centre of each caption in percent of the frame (default: both centred, stacked in the middle). */
  textPos?: { left: Landing; right: Landing };
  /** Preview only: outline the inset of this photo when it is `index - 1`. */
  highlightIndex?: number;
};

export const HIGHLIGHT_COLOR = '#8b7bff';

/** Layers narrower than this (in device pixels) are not drawn. */
const MIN_LAYER_PX = 1.5;
/** How far the stop-motion nudges move the camera. */
const NUDGE_STRENGTH = 0.95;
const TEXT_SIZE_RATIO = 0.06;
/** Captions keep this far from the frame edge. */
const TEXT_PAD_RATIO = 0.04;
/** Smallest caption size (before the size multiplier) before the text is condensed instead. */
const TEXT_MIN_SIZE_RATIO = 0.03;
/** A caption may span this much of the frame width. */
const TEXT_MAX_WIDTH_RATIO = 0.92;

export const DEFAULT_TEXT_POS: { left: Landing; right: Landing } = {
  left: { x: 50, y: 44 },
  right: { x: 50, y: 58 },
};

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function fontString(px: number, family: string, weight: number): string {
  const fam = /["',]/.test(family) ? family : `"${family}"`;
  return `${weight} ${px}px ${fam}`;
}

export type CaptionKey = 'left' | 'right';

/** Where a caption is drawn, in device pixels: its centre, size and font size. */
export type CaptionBox = { key: CaptionKey; text: string; cx: number; cy: number; w: number; h: number; size: number; maxWidth: number };

const clampTo = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

/**
 * Lays out the non-empty captions: each at the largest size (up to the chosen
 * size) that fits the frame width, centred on its position and kept inside
 * the frame. Leaves ctx.font set to the last caption's font.
 */
export function layoutCaptions(ctx: Ctx2D, W: number, H: number, opts: RenderOptions): CaptionBox[] {
  const scale = Math.min(2, Math.max(0.5, opts.textScale ?? 1));
  const weight = opts.fontWeight ?? 400;
  const pos = opts.textPos ?? DEFAULT_TEXT_POS;
  const pad = W * TEXT_PAD_RATIO;
  const maxWidth = W * TEXT_MAX_WIDTH_RATIO;
  const out: CaptionBox[] = [];
  for (const key of ['left', 'right'] as const) {
    const text = key === 'left' ? opts.textLeft : opts.textRight;
    if (!text) continue;
    const base = Math.round(H * TEXT_SIZE_RATIO * scale);
    const min = Math.round(H * TEXT_MIN_SIZE_RATIO * scale);
    ctx.font = fontString(base, opts.fontFamily, weight);
    let size = base;
    let w = ctx.measureText(text).width;
    if (w > maxWidth) {
      size = Math.max(min, Math.floor((base * maxWidth) / w));
      ctx.font = fontString(size, opts.fontFamily, weight);
      w = Math.min(maxWidth, ctx.measureText(text).width);
    }
    const h = size;
    const cx = clampTo((W * pos[key].x) / 100, pad + w / 2, W - pad - w / 2);
    const cy = clampTo((H * pos[key].y) / 100, pad + h / 2, H - pad - h / 2);
    out.push({ key, text, cx, cy, w, h, size, maxWidth });
  }
  return out;
}

function clearShadow(ctx: Ctx2D): void {
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

/**
 * Draws one frame of the pile-up. Shared by the live preview and the export,
 * so both produce identical pixels for the same state.
 */
export function renderFrame(
  ctx: Ctx2D,
  W: number,
  H: number,
  photos: Pick<Photo, 'landing'>[],
  getImage: ImageSourceFn,
  state: FrameState,
  opts: RenderOptions,
): void {
  // 1. Known state, cleared to black.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  clearShadow(ctx);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  if (photos.length === 0) return;
  const top = Math.min(Math.max(0, Math.floor(state.index)), photos.length - 1);

  // 2. Camera: log-space zoom from the previous photo's inset to the full frame.
  // Everything up to the captions runs in try/finally so the save stack is
  // always unwound, even if getImage throws.
  ctx.save();
  let saves = 0;
  try {
    // The whole next scene is one rigid composition and the camera pulls back
    // out of it. A stop-motion nudge jitters zoom and position slightly; the
    // pan is clamped so the frame edge never shows.
    let cameraScale = 1;
    if (top > 0 && state.progress < 1) {
      const p = Math.max(0, state.progress);
      const [nz, nx, ny] = state.nudge ?? [0, 0, 0];
      cameraScale = Math.max(1, (1 / INSET_SCALE) ** (1 - p) * (1 + nz));
      const { fx, fy } = zoomFocus(photos[top - 1].landing, W, H);
      const margin = cameraScale - 1;
      const camX = Math.max(-margin, Math.min(0, (-margin * fx) / W + nx * NUDGE_STRENGTH));
      const camY = Math.max(-margin, Math.min(0, (-margin * fy) / H + ny * NUDGE_STRENGTH));
      ctx.translate(W * camX, H * camY);
      ctx.scale(cameraScale, cameraScale);
    }

    // 3. Layers, outer first. Each inset is just the photo, cover-cropped and
    // drawn in the parent's scaled space: no print border, no drop shadow.
    // Iterative: the depth ends once a layer would be under MIN_LAYER_PX wide.
    let i = top;
    let scale = cameraScale;
    for (;;) {
      const img = getImage(i, scale);
      const size = sourceSize(img);
      const c = coverRect(size.w, size.h, W, H);
      ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, W, H);

      if (i === 0 || W * scale * INSET_SCALE < MIN_LAYER_PX) break;

      const r = insetRect(photos[i - 1].landing, W, H);
      ctx.save();
      saves++;
      ctx.translate(r.x, r.y);
      ctx.scale(INSET_SCALE, INSET_SCALE);

      i -= 1;
      scale *= INSET_SCALE;
    }
    for (; saves > 0; saves--) ctx.restore();

    // 4. Preview-only highlight of the inset that just landed (camera space).
    if (opts.highlightIndex !== undefined && top > 0 && opts.highlightIndex === top - 1) {
      // The 2px line is centred on the photo edge, so half of it lies outside.
      const r = insetRect(photos[top - 1].landing, W, H);
      const lw = 2 / cameraScale;
      ctx.strokeStyle = HIGHLIGHT_COLOR;
      ctx.lineWidth = lw;
      ctx.strokeRect(r.x - lw / 2, r.y - lw / 2, r.w + lw, r.h + lw);
    }
  } finally {
    for (; saves > 0; saves--) ctx.restore();
    ctx.restore();
  }

  // 5. Captions in device space, centred on their positions.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (opts.textLeft || opts.textRight) {
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = H * 0.02;
    ctx.shadowOffsetY = H * 0.003;
    const weight = opts.fontWeight ?? 400;
    for (const c of layoutCaptions(ctx, W, H, opts)) {
      ctx.font = fontString(c.size, opts.fontFamily, weight);
      // maxWidth condenses anything still too wide at the minimum size.
      ctx.fillText(c.text, c.cx, c.cy, c.maxWidth);
    }
    ctx.restore();
  }
}
