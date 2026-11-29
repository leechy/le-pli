/// <reference types="vite/client" />
// The book pages used on the stand: the lab fixture, bundled so that it also works on the hosted site.
import '../lab/fixture/page.css';
import rawFragment from '../lab/fixture/page.frag.html?raw';
import picUrl from '../lab/fixture/pic.svg';

const fragment = rawFragment.replace('pic.svg', picUrl);

/** Builds one fixture page (600×800 CSS px) and appends it to `host`. */
export function makePage(host: Element, heading?: string): HTMLElement {
  const t = document.createElement('div'); t.innerHTML = fragment;
  const el = t.firstElementChild as HTMLElement;
  if (heading) el.querySelector('h1')!.textContent = heading;
  host.append(el);
  return el;
}

export const SHEET = { width: 600, height: 800 };

/** Resolves when the document's fonts and the images inside `root` have loaded. */
export async function assetsReady(root: ParentNode = document): Promise<void> {
  await document.fonts.ready;
  await Promise.all([...root.querySelectorAll('img')].map(i => (i.complete ? undefined : new Promise(r => { i.onload = i.onerror = r; }))));
}

/** Copies a page texture into a new 2D canvas (texture row 0 is the top of the page). */
export function textureToCanvas(gl: WebGL2RenderingContext, texture: WebGLTexture, size: { width: number; height: number }): HTMLCanvasElement {
  const { width, height } = size, px = new Uint8ClampedArray(width * height * 4), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  c.getContext('2d')!.putImageData(new ImageData(px, width, height), 0, 0);
  return c;
}
