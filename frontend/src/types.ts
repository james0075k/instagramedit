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
};
export type FrameState = { index: number; progress: number };
