export type Format = 'horizontal' | 'vertical';
export type Quality = 'hd' | '4k';
/** What the pile-up is made of: photos only, or videos only. Never both. */
export type MediaMode = 'photo' | 'video';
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
  /** Set for a video; `preview` is then the clip's first frame. */
  clip?: Clip;
};
/** A video item. It plays whole, exactly as added, while it is full-screen. */
export type Clip = {
  /** Object URL of the file, for the preview player. */
  url: string;
  durationMs: number;
  /** How long it holds full-screen: its whole length. */
  clipMs: number;
  /** Last frame, shown once the clip is nested in later items. */
  endFrame: ImageBitmap;
};
export type Settings = {
  /** Photos or videos; changed only with the setMode action, which swaps the lists. */
  mode: MediaMode;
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
