import type { FrameState, Photo } from '../types';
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

export type RenderOptions = {
  textLeft: string;
  textRight: string;
  fontFamily: string;
  /** Preview only: outline the inset of this photo when it is `index - 1`. */
  highlightIndex?: number;
};

export const HIGHLIGHT_COLOR = '#8b7bff';

/** Layers narrower than this (in device pixels) are not drawn. */
const MIN_LAYER_PX = 1.5;
/** How far the stop-motion nudges move the camera. */
const NUDGE_STRENGTH = 0.95;
const TEXT_SIZE_RATIO = 0.06;
const TEXT_PAD_RATIO = 0.04;
/** Smallest caption size before the text is condensed instead. */
const TEXT_MIN_SIZE_RATIO = 0.03;
/** Each caption keeps to its own half of the frame. */
const TEXT_MAX_WIDTH_RATIO = 0.46;

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function fontString(px: number, family: string): string {
  const fam = /["',]/.test(family) ? family : `"${family}"`;
  return `${px}px ${fam}`;
}

/**
 * Sets the largest font (up to the default size, down to the minimum) at which
 * `text` fits in `maxWidth`, and returns that size.
 */
function fitCaption(ctx: Ctx2D, text: string, maxWidth: number, H: number, family: string): number {
  const base = Math.round(H * TEXT_SIZE_RATIO);
  const min = Math.round(H * TEXT_MIN_SIZE_RATIO);
  ctx.font = fontString(base, family);
  const width = ctx.measureText(text).width;
  if (width <= maxWidth) return base;
  const size = Math.max(min, Math.floor((base * maxWidth) / width));
  ctx.font = fontString(size, family);
  return size;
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
      const c = coverRect(img.width, img.height, W, H);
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

  // 5. Captions in device space.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (opts.textLeft || opts.textRight) {
    const pad = W * TEXT_PAD_RATIO;
    const maxWidth = W * TEXT_MAX_WIDTH_RATIO;
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = H * 0.02;
    ctx.shadowOffsetY = H * 0.003;
    if (opts.textLeft) {
      ctx.textAlign = 'left';
      fitCaption(ctx, opts.textLeft, maxWidth, H, opts.fontFamily);
      // maxWidth condenses anything still too wide at the minimum size.
      ctx.fillText(opts.textLeft, pad, H - pad, maxWidth);
    }
    if (opts.textRight) {
      ctx.textAlign = 'right';
      fitCaption(ctx, opts.textRight, maxWidth, H, opts.fontFamily);
      ctx.fillText(opts.textRight, W - pad, H - pad, maxWidth);
    }
    ctx.restore();
  }
}
