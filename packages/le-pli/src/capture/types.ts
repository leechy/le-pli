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
  /**
   * `auto` (default): HTML-in-Canvas where the browser has it and the page is inside the canvas, the foreignObject
   * fallback otherwise. `foreign-object`: always the fallback.
   */
  backend?: 'auto' | 'foreign-object';
}

export interface PageCapture {
  readonly index: number;
  readonly el: HTMLElement;
  /** For debugging only: callers never need to branch on it. */
  readonly backend: Backend;
  /** Resolves once the first texture (with fonts) is uploaded. */
  readonly ready: Promise<void>;
  /** Row 0 is the top of the page. Null while the element has no size or is not in the document. */
  readonly texture: WebGLTexture | null;
  /** Texture size in device pixels: the element's layout size × devicePixelRatio, less if the GPU limit forces it. */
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

/**
 * Events on a page element (they do not bubble): its picture is about to be taken, and it is no longer needed. A long
 * book can keep its pages empty and fill each on the first, in the handler itself; the second is the time to empty it.
 */
export const PAGE_NEEDED = 'pageneeded', PAGE_RELEASED = 'pagereleased';
