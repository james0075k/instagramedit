import type { Format, Landing, Quality } from '../types';

export const INSET_SCALE = 0.12;

export const EXPORT_PRESETS: Record<Quality, Record<Format, { width: number; height: number }>> = {
  hd: {
    horizontal: { width: 1600, height: 1200 },
    vertical: { width: 1200, height: 1600 },
  },
  '4k': {
    horizontal: { width: 2880, height: 2160 },
    vertical: { width: 2160, height: 2880 },
  },
};

export const BITRATE: Record<Quality, number> = {
  hd: 12_000_000,
  '4k': 35_000_000,
};

export function coverRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (srcAspect > dstAspect) {
    const sw = srcH * dstAspect;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstAspect;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

export function zoomFocus(landing: Landing, W: number, H: number): { fx: number; fy: number } {
  return { fx: (W * landing.x) / 100, fy: (H * landing.y) / 100 };
}

export function insetRect(
  landing: Landing,
  W: number,
  H: number,
): { x: number; y: number; w: number; h: number } {
  return {
    x: (W * (1 - INSET_SCALE) * landing.x) / 100,
    y: (H * (1 - INSET_SCALE) * landing.y) / 100,
    w: W * INSET_SCALE,
    h: H * INSET_SCALE,
  };
}

const clamp100 = (v: number): number => Math.min(100, Math.max(0, v));

export function landingFromPointer(px: number, py: number, W: number, H: number): Landing {
  const x = ((px - (W * INSET_SCALE) / 2) / (W * (1 - INSET_SCALE))) * 100;
  const y = ((py - (H * INSET_SCALE) / 2) / (H * (1 - INSET_SCALE))) * 100;
  return { x: clamp100(x), y: clamp100(y) };
}

const DEFAULT_LANDINGS: Landing[] = [
  { x: 86, y: 82 },
  { x: 14, y: 80 },
  { x: 84, y: 18 },
  { x: 16, y: 20 },
];

export function defaultLanding(index: number): Landing {
  const l = DEFAULT_LANDINGS[((index % 4) + 4) % 4];
  return { x: l.x, y: l.y };
}
