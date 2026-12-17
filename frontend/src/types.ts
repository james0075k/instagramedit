export type Format = 'horizontal' | 'vertical';
export type Quality = 'hd' | '4k';
export type Landing = { x: number; y: number };
export type Photo = {
  id: string;
  name: string;
  file: File | null;
  preview: ImageBitmap;
  width: number;
  height: number;
  landing: Landing;
  sample: boolean;
};
export type Settings = {
  format: Format;
  quality: Quality;
  durationScale: number;
  textLeft: string;
  textRight: string;
  /** Caption font id from render/captionFont. */
  fontId: string;
  /** Caption size multiplier, 0.5 to 2. */
  textScale: number;
  /** Centre of each caption, in percent of the frame. */
  textLeftPos: Landing;
  textRightPos: Landing;
};
/** progress: eased zoom-out fraction (1 = settled). nudge: [zoom, x, y] stop-motion camera jitter. */
export type FrameState = { index: number; progress: number; nudge?: readonly [number, number, number] };
