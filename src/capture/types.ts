export type Fit = 'layout' | 'contain' | 'none';
export type AlignAxis = 'start' | 'center' | 'end';
export interface Align { x?: AlignAxis; y?: AlignAxis }
export interface Size { width: number; height: number }

/** Fractions of the sheet, origin top-left. May extend outside 0..1 when content overflows. */
export interface Rect { x: number; y: number; width: number; height: number }

export type Backend = 'html-in-canvas' | 'foreign-object';

export interface AddOptions {
  /** Page number; returned as is. */
  index: number;
  /** Sheet size in CSS pixels. */
  sheet: Size;
  fit?: Fit;
  align?: Align;
}

export interface CapturerOptions {
  /** The canvas the page-flip renderer draws into. */
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  /** Defaults to `devicePixelRatio`. */
  pixelRatio?: number;
}

export interface PageCapture {
  readonly index: number;
  readonly el: HTMLElement;
  /** For debugging only: callers never need to branch on it. */
  readonly backend: Backend;
  /** Resolves once the first texture (with fonts) is uploaded. */
  readonly ready: Promise<void>;
  readonly texture: WebGLTexture | null;
  /** Texture size in device pixels. */
  readonly size: Size;
  /** Where the content lies on the sheet. */
  readonly rect: Rect;
  /** Called after the texture has been rewritten. */
  onupdate: (() => void) | null;
  refresh(): Promise<void>;
  /** Frees the texture; the element is left untouched. */
  release(): void;
}

export interface Capturer {
  add(el: HTMLElement, options: AddOptions): PageCapture;
  /** Called after an html-in-canvas paint pass has uploaded textures. */
  onaftercapture: (() => void) | null;
  dispose(): void;
}
