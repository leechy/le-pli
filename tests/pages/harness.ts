/// <reference types="vite/client" />
// Test bench: builds scenes from the lab fixture and hands results back to Playwright as PNG data URLs.
import { createCapturer } from '../../packages/le-pli/src/capture';
import type { Align, Backend, Capturer, Fit, PageCapture, Rect, Size } from '../../packages/le-pli/src/capture';
import { prepareCss, renderToImage, warmUp } from '../../packages/le-pli/src/capture/foreign-object';
// Imported raw: fetched as a page, Vite's dev server would inject its client script into the fragment.
import rawFragment from '../../lab/fixture/page.frag.html?raw';

const fragment = rawFragment.replace('pic.svg', '/lab/fixture/pic.svg');
const refHost = document.getElementById('ref')!, stage = document.getElementById('stage')!;
const SHEET: Size = { width: 600, height: 800 };

function makePage(host: Element): HTMLElement {
  const t = document.createElement('div'); t.innerHTML = fragment;
  const el = t.firstElementChild as HTMLElement; host.append(el); return el;
}
const ref = makePage(refHost);
await document.fonts.ready;
await Promise.all([...document.images].map(i => i.decode().catch(() => {})));

/** Page host with the canvas in its shadow root; light-DOM children are slotted into the canvas. */
customElements.define('x-book', class extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<canvas style="width:600px;height:800px;display:block"><slot></slot></canvas>'; }
});

export interface CaptureOptions {
  /** Where the page lives: next to the canvas, as its direct child, or slotted into it. */
  mode: 'outside' | 'canvas-child' | 'slot';
  fit?: Fit; align?: Align; elSize?: Size; hidden?: boolean; maxTexture?: number;
  /** Leave UNPACK_FLIP_Y_WEBGL set, as many renderers do. */
  flipY?: boolean;
  /** Give the heading a web font that is still downloading when the page is added. */
  lateFont?: boolean;
  /** Add a page that uses no web font to the same capturer first. */
  plainFirst?: boolean;
  /** Size and position the page from outside: absolutely positioned, width in percent of a wrapper. */
  outerLayout?: boolean;
  /** Pretend the browser's HTML-in-Canvas snapshot comes out empty, as it does on some phones for a page that is not fully on screen. */
  blankSnapshots?: boolean;
  /** With `plainFirst`: the plain page's snapshots come out empty from its second one on. */
  plainGoesBlank?: boolean;
  /** The page has no background and nothing across its middle: only a block at the top. */
  sparse?: boolean;
  /** Ask the capturer for the fallback even where HTML-in-Canvas would do. */
  forceFallback?: boolean;
  /** Slot mode only: do not attach the book (and its canvas) to the document. */
  detached?: boolean;
}
export interface Snapshot {
  png: string | null; size: Size; rect: Rect; backend: Backend; textures: number;
  /** Whether `ready` settled within two seconds. */
  ready: 'resolved' | 'pending';
  /** document.fonts.status at the moment `ready` resolved. */
  fontsAtReady: string;
  flipY: boolean;
}

let live = new Set<WebGLTexture>();

const harness = {
  capturer: null as Capturer | null,
  page: null as PageCapture | null,
  plain: null as PageCapture | null,
  el: null as HTMLElement | null,
  gl: null as WebGL2RenderingContext | null,
  updates: 0,
  ready: 'pending' as 'resolved' | 'pending',
  fontsAtReady: '',

  /** Builds a second page in #stage whose image cannot be downloaded. */
  async buildBrokenImagePage(): Promise<void> {
    stage.replaceChildren();
    const img = makePage(stage).querySelector('img')!; img.src = '/lab/fixture/does-not-exist.png';
    await new Promise(r => { img.onerror = r; img.onload = r; });
  },

  /** foreignObject capture of the page as a PNG data URL, at devicePixelRatio. */
  async foImage(opts: { warm?: boolean; stage?: boolean } = {}): Promise<string> {
    const el = opts.stage ? (stage.firstElementChild as HTMLElement) : ref;
    const css = await prepareCss();
    if (opts.warm) await warmUp(el, css);
    const image = await renderToImage(el, { scale: devicePixelRatio, css });
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
    c.getContext('2d')!.drawImage(image, 0, 0);
    return c.toDataURL();
  },

  /** Builds a scene, adds its page to a fresh capturer and waits until it is ready. */
  async capture(opts: CaptureOptions): Promise<Snapshot> {
    stage.replaceChildren(); stage.style.cssText += ';display:flex;gap:10px;align-items:flex-start';
    let canvas: HTMLCanvasElement, el: HTMLElement;
    if (opts.mode === 'slot') {
      const book = document.createElement('x-book'); if (!opts.detached) stage.append(book);
      canvas = book.shadowRoot!.querySelector('canvas')!; el = makePage(book);
    } else {
      canvas = document.createElement('canvas'); canvas.style.cssText = 'width:600px;height:800px;display:block;flex:none'; stage.append(canvas);
      let host: Element = opts.mode === 'canvas-child' ? canvas : stage;
      if (opts.outerLayout) {
        host = document.createElement('div'); (host as HTMLElement).style.cssText = 'position:relative;width:1200px;height:900px;flex:none'; stage.append(host);
      }
      el = makePage(host);
      if (opts.outerLayout) el.style.cssText = 'position:absolute;left:60px;top:40px;width:50%';
    }
    const pageHost = el.parentElement!;
    canvas.width = SHEET.width * devicePixelRatio; canvas.height = SHEET.height * devicePixelRatio;
    if (opts.elSize) { el.style.width = opts.elSize.width + 'px'; el.style.height = opts.elSize.height + 'px'; }
    if (opts.hidden) el.style.display = 'none';
    if (opts.sparse) { el.style.background = 'transparent'; el.innerHTML = '<div style="height:120px;background:#246"></div>'; }
    // Let the scene's images finish loading first, so that their load events are not counted as updates.
    await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? undefined : new Promise(r => { i.onload = i.onerror = r; })));
    await new Promise(r => setTimeout(r, 50));

    const gl = canvas.getContext('webgl2')!;
    // Count live textures, and optionally pretend the GPU has a small texture limit.
    live = new Set();
    const create = gl.createTexture.bind(gl), del = gl.deleteTexture.bind(gl), param = gl.getParameter.bind(gl);
    gl.createTexture = () => { const t = create(); live.add(t); return t; };
    gl.deleteTexture = t => { if (t) live.delete(t); del(t); };
    if (opts.maxTexture) gl.getParameter = p => (p === gl.MAX_TEXTURE_SIZE ? opts.maxTexture : param(p));
    if (opts.flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (opts.blankSnapshots && 'texElementSubImage2D' in gl) (gl as unknown as { texElementSubImage2D: () => void }).texElementSubImage2D = () => {};

    const capturer = createCapturer({ canvas, gl, backend: opts.forceFallback ? 'foreign-object' : 'auto' });
    if (opts.plainFirst) {
      const plain = document.createElement('div'); plain.textContent = 'A page set in a system font.';
      plain.style.cssText = 'width:600px;height:800px;font:16px sans-serif;background:#fff'; pageHost.prepend(plain);
      harness.plain = capturer.add(plain, { index: 1, sheet: SHEET });
      await harness.plain.ready;
      if (opts.plainGoesBlank && 'texElementSubImage2D' in gl) {
        const real = (gl as unknown as { texElementSubImage2D: (...a: unknown[]) => void }).texElementSubImage2D.bind(gl);
        (gl as unknown as { texElementSubImage2D: (...a: unknown[]) => void }).texElementSubImage2D = (...a) => {
          if (a[4] !== plain) return real(...a);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 600 * devicePixelRatio, 800 * devicePixelRatio, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); // nothing painted
        };
        plain.append(' And changed.'); // only a page that changed is painted again
      }
    }
    if (opts.lateFont) {
      const style = document.createElement('style');
      style.textContent = '@font-face{font-family:Late;src:url(/lab/fixture/literata-latin-700-normal.woff2?late) format("woff2")}';
      document.head.append(style);
      el.querySelector('h1')!.style.fontFamily = 'Late, serif';
      el.querySelector('h1')!.textContent = 'Late font heading';
      void el.offsetWidth; // start the download
    }
    const page = capturer.add(el, { index: 0, sheet: SHEET, fit: opts.fit, align: opts.align });
    Object.assign(harness, { capturer, page, el, gl, updates: 0, ready: 'pending', fontsAtReady: '' });
    page.onupdate = () => { harness.updates++; };
    harness.ready = await Promise.race([
      page.ready.then(() => { harness.fontsAtReady = document.fonts.status; return 'resolved' as const; }),
      new Promise<'pending'>(r => setTimeout(() => r('pending'), 2000)),
    ]);
    return harness.snapshot();
  },

  show(): void { harness.el!.style.display = ''; },
  liveTextures(): number { return live.size; },

  /** The page's texture read back through a framebuffer. Texture row 0 is the top of the page. */
  readPng(): string | null {
    const { gl, page } = harness;
    if (!gl || !page || !page.texture) return null;
    const { width, height } = page.size, px = new Uint8ClampedArray(width * height * 4), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, page.texture, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (complete) gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
    if (!complete) return null;
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    c.getContext('2d')!.putImageData(new ImageData(px, width, height), 0, 0);
    return c.toDataURL();
  },

  snapshot(): Snapshot {
    const p = harness.page!;
    return { png: harness.readPng(), size: { ...p.size }, rect: { ...p.rect }, backend: p.backend, textures: live.size,
      ready: harness.ready, fontsAtReady: harness.fontsAtReady, flipY: harness.gl!.getParameter(harness.gl!.UNPACK_FLIP_Y_WEBGL) };
  },
};
export type Harness = typeof harness;
declare global { interface Window { harness: Harness } }
window.harness = harness;
document.title = 'ready';

// Stock-Firefox run: capture, show the texture right of the reference (same size), report to the runner.
if (location.search.includes('hold')) {
  const snap = await harness.capture({ mode: 'outside' });
  const shot = document.createElement('img'); shot.id = 'shot';
  shot.style.cssText = 'position:absolute;left:610px;top:0;width:600px;height:800px';
  if (snap.png) { shot.src = snap.png; await shot.decode(); }
  document.body.append(shot);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  await fetch('/done', { method: 'POST', body: JSON.stringify({ ua: navigator.userAgent, dpr: devicePixelRatio, ...snap }) });
}
