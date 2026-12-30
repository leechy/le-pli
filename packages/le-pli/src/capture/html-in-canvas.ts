// HTML-in-Canvas (Chrome 157+): the browser rasterises a canvas descendant straight into a WebGL texture.
// The element must be a flat-tree descendant of the canvas and carry `drawable`; the canvas needs `content="drawable"`.

interface HicContext extends WebGL2RenderingContext {
  texElementSubImage2D(target: GLenum, level: GLint, xoffset: GLint, yoffset: GLint, element: Element): void;
}
export interface HicCanvas extends HTMLCanvasElement {
  /** `changedElements`: the drawable children that look different from the last pass. */
  onpaint: ((e?: Event & { changedElements?: readonly Element[] }) => void) | null;
  requestPaint(): void;
}

export function supportsHtmlInCanvas(gl: WebGL2RenderingContext): boolean {
  return typeof (gl as Partial<HicContext>).texElementSubImage2D === 'function'
    && typeof (gl.canvas as Partial<HicCanvas>).requestPaint === 'function';
}

/** True when `el` is inside `canvas` in the flat tree: a DOM descendant, or slotted into it through shadow roots. */
export function isCanvasDescendant(el: Element, canvas: HTMLCanvasElement): boolean {
  let node: Node | null = el;
  while (node) {
    const parent: Node | null = (node instanceof Element && node.assignedSlot) || node.parentNode;
    node = parent instanceof ShadowRoot ? parent.host : parent;
    if (node === canvas) return true;
  }
  return false;
}

/** Writes the element's current rendering into the bound-size texture. Call only inside `canvas.onpaint`. */
export function uploadElement(gl: WebGL2RenderingContext, texture: WebGLTexture, el: HTMLElement): void {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  (gl as HicContext).texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, el);
}
