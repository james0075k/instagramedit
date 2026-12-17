// A fake 2D canvas context that records the calls the renderer makes and
// tracks the current affine transform (with a save/restore stack), so tests
// can assert where and at what scale things were drawn.

export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };

export type FakeImage = { width: number; height: number; tag?: string };

export type DrawImageCall = {
  image: FakeImage;
  args: number[];
  matrix: Matrix;
  scale: number;
  shadowBlur: number;
  shadowColor: string;
};

export type Call =
  | { op: 'drawImage'; call: DrawImageCall }
  | { op: 'translate'; args: [number, number] }
  | { op: 'scale'; args: [number, number] }
  | { op: 'save' }
  | { op: 'restore' }
  | { op: 'setTransform'; args: number[] }
  | { op: 'fillRect'; args: number[]; fillStyle: string; shadowBlur: number; scale: number }
  | { op: 'clearRect'; args: number[] }
  | { op: 'strokeRect'; args: number[]; strokeStyle: string; lineWidth: number; scale: number }
  | { op: 'fillText'; args: [string, number, number]; maxWidth?: number; font: string; textAlign: string; scale: number };

type State = {
  matrix: Matrix;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  shadowBlur: number;
  shadowColor: string;
  shadowOffsetX: number;
  shadowOffsetY: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  globalAlpha: number;
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
};

const identity = (): Matrix => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

export class RecordingContext {
  calls: Call[] = [];
  private stack: State[] = [];
  private s: State = {
    matrix: identity(),
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    shadowBlur: 0,
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'low',
  };

  get fillStyle(): string { return this.s.fillStyle; }
  set fillStyle(v: string) { this.s.fillStyle = v; }
  get strokeStyle(): string { return this.s.strokeStyle; }
  set strokeStyle(v: string) { this.s.strokeStyle = v; }
  get lineWidth(): number { return this.s.lineWidth; }
  set lineWidth(v: number) { this.s.lineWidth = v; }
  get shadowBlur(): number { return this.s.shadowBlur; }
  set shadowBlur(v: number) { this.s.shadowBlur = v; }
  get shadowColor(): string { return this.s.shadowColor; }
  set shadowColor(v: string) { this.s.shadowColor = v; }
  get shadowOffsetX(): number { return this.s.shadowOffsetX; }
  set shadowOffsetX(v: number) { this.s.shadowOffsetX = v; }
  get shadowOffsetY(): number { return this.s.shadowOffsetY; }
  set shadowOffsetY(v: number) { this.s.shadowOffsetY = v; }
  get font(): string { return this.s.font; }
  set font(v: string) { this.s.font = v; }
  get textAlign(): string { return this.s.textAlign; }
  set textAlign(v: string) { this.s.textAlign = v; }
  get textBaseline(): string { return this.s.textBaseline; }
  set textBaseline(v: string) { this.s.textBaseline = v; }
  get globalAlpha(): number { return this.s.globalAlpha; }
  set globalAlpha(v: number) { this.s.globalAlpha = v; }
  get imageSmoothingEnabled(): boolean { return this.s.imageSmoothingEnabled; }
  set imageSmoothingEnabled(v: boolean) { this.s.imageSmoothingEnabled = v; }
  get imageSmoothingQuality(): string { return this.s.imageSmoothingQuality; }
  set imageSmoothingQuality(v: string) { this.s.imageSmoothingQuality = v; }

  /** Current uniform scale (x axis) of the transform. */
  get currentScale(): number {
    return Math.hypot(this.s.matrix.a, this.s.matrix.b);
  }

  get matrix(): Matrix {
    return { ...this.s.matrix };
  }

  get depth(): number {
    return this.stack.length;
  }

  save(): void {
    this.stack.push({ ...this.s, matrix: { ...this.s.matrix } });
    this.calls.push({ op: 'save' });
  }

  restore(): void {
    const prev = this.stack.pop();
    if (prev) this.s = prev;
    this.calls.push({ op: 'restore' });
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.s.matrix = { a, b, c, d, e, f };
    this.calls.push({ op: 'setTransform', args: [a, b, c, d, e, f] });
  }

  resetTransform(): void {
    this.setTransform(1, 0, 0, 1, 0, 0);
  }

  translate(x: number, y: number): void {
    const m = this.s.matrix;
    m.e += m.a * x + m.c * y;
    m.f += m.b * x + m.d * y;
    this.calls.push({ op: 'translate', args: [x, y] });
  }

  scale(sx: number, sy: number): void {
    const m = this.s.matrix;
    m.a *= sx;
    m.b *= sx;
    m.c *= sy;
    m.d *= sy;
    this.calls.push({ op: 'scale', args: [sx, sy] });
  }

  drawImage(image: FakeImage, ...args: number[]): void {
    this.calls.push({
      op: 'drawImage',
      call: {
        image,
        args,
        matrix: { ...this.s.matrix },
        scale: this.currentScale,
        shadowBlur: this.s.shadowBlur,
        shadowColor: this.s.shadowColor,
      },
    });
  }

  clearRect(...args: number[]): void {
    this.calls.push({ op: 'clearRect', args });
  }

  fillRect(...args: number[]): void {
    this.calls.push({
      op: 'fillRect',
      args,
      fillStyle: this.s.fillStyle,
      shadowBlur: this.s.shadowBlur,
      scale: this.currentScale,
    });
  }

  strokeRect(...args: number[]): void {
    this.calls.push({
      op: 'strokeRect',
      args,
      strokeStyle: this.s.strokeStyle,
      lineWidth: this.s.lineWidth,
      scale: this.currentScale,
    });
  }

  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    this.calls.push({
      op: 'fillText',
      args: [text, x, y],
      maxWidth,
      font: this.s.font,
      textAlign: this.s.textAlign,
      scale: this.currentScale,
    });
  }

  /** Half an em per character at the current font size. */
  measureText(text: string): { width: number } {
    const px = parseFloat(/([\d.]+)px/.exec(this.s.font)?.[1] ?? "") || 10;
    return { width: text.length * px * 0.5 };
  }

  beginPath(): void {}
  closePath(): void {}
  rect(): void {}
  fill(): void {}
  stroke(): void {}

  // Typed accessors for assertions.
  draws(): DrawImageCall[] {
    return this.calls.flatMap((c) => (c.op === 'drawImage' ? [c.call] : []));
  }

  texts(): Extract<Call, { op: 'fillText' }>[] {
    return this.calls.flatMap((c) => (c.op === 'fillText' ? [c] : []));
  }

  fills(): Extract<Call, { op: 'fillRect' }>[] {
    return this.calls.flatMap((c) => (c.op === 'fillRect' ? [c] : []));
  }

  translates(): [number, number][] {
    return this.calls.flatMap((c) => (c.op === 'translate' ? [c.args] : []));
  }

  strokes(): Extract<Call, { op: 'strokeRect' }>[] {
    return this.calls.flatMap((c) => (c.op === 'strokeRect' ? [c] : []));
  }

  asContext(): CanvasRenderingContext2D {
    return this as unknown as CanvasRenderingContext2D;
  }
}

export function applyMatrix(m: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

export function fakeImage(width: number, height: number, tag?: string): FakeImage {
  return { width, height, tag };
}
