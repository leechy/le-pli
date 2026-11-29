import { invalidateCss, prepareCss, renderToImage, warmUp } from './foreign-object';
import { isCanvasDescendant, supportsHtmlInCanvas, uploadElement, type HicCanvas } from './html-in-canvas';
import { computeRect } from './placement';
import { watchElement, watchStyles } from './watch';
import type { AddOptions, Align, Backend, Capturer, CapturerOptions, Fit, PageCapture, Rect, Size } from './types';

const EMPTY: Size = { width: 0, height: 0 };

class Page implements PageCapture {
  index = 0;
  sheet: Size = EMPTY;
  fit: Fit = 'layout';
  align: Align | undefined;
  backend: Backend = 'foreign-object';
  texture: WebGLTexture | null = null;
  size: Size = EMPTY;
  rect: Rect = { x: 0, y: 0, width: 0, height: 0 };
  onupdate: (() => void) | null = null;
  ready!: Promise<void>;
  released = false;
  /** Stops change detection (foreignObject path only). */
  unwatch: (() => void) | undefined;
  private running: Promise<void> | undefined;
  private again = false;

  constructor(readonly el: HTMLElement, private readonly owner: Owner) {}

  configure(o: AddOptions): void {
    this.index = o.index; this.sheet = o.sheet; this.fit = o.fit ?? 'layout'; this.align = o.align;
    this.place();
  }

  /** Element size in CSS pixels; also updates `rect`. */
  place(): Size {
    const box = this.el.getBoundingClientRect(), css = { width: box.width, height: box.height };
    this.rect = computeRect(css, this.sheet, css.width > 0 && css.height > 0 ? this.fit : 'none', this.align).rect;
    return css;
  }

  /** Captures now; a call made while a capture is running is folded into one follow-up capture. */
  capture(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      do {
        this.again = false;
        try { await this.owner.capture(this); } catch (e) { console.error('le-pli: capture failed', e); }
      } while (this.again && !this.released);
    })().finally(() => { this.running = undefined; });
    return this.running;
  }

  async refresh(): Promise<void> {
    if (this.released) return;
    await this.capture();
    // On the html-in-canvas path the paint pass itself notifies.
    if (!this.released && this.backend === 'foreign-object') this.onupdate?.();
  }

  release(): void { this.owner.release(this); }
}

interface Owner {
  capture(page: Page): Promise<void>;
  release(page: Page): void;
}

export function createCapturer(options: CapturerOptions): Capturer {
  const { gl, canvas } = options;
  const hic = supportsHtmlInCanvas(gl);
  /** Resolvers of html-in-canvas captures waiting for the next paint pass. */
  let waiting: (() => void)[] = [];
  /** Pages whose first paint pass has happened; later passes count as updates. */
  const painted = new WeakSet<Page>();
  /** Stops watching the document's stylesheets; set while at least one fallback page exists. */
  let unwatchStyles: (() => void) | undefined;
  const fallbackPages = (): Page[] => [...pages.values()].filter(p => p.backend === 'foreign-object');
  const pixelRatio = options.pixelRatio ?? devicePixelRatio;
  const pages = new Map<HTMLElement, Page>();
  let fontsWarm: Promise<void> | undefined;
  let warnedClamp = false;

  function freeTexture(page: Page): void {
    if (page.texture) gl.deleteTexture(page.texture);
    page.texture = null; page.size = EMPTY;
  }

  /** Uploads without disturbing the renderer's GL state. Texture row 0 is the top of the page. */
  function upload(page: Page, image: HTMLImageElement): void {
    const boundBefore = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    const flipBefore = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean;
    const fresh = !page.texture;
    page.texture ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, page.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (fresh) configureTexture();
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipBefore);
    gl.bindTexture(gl.TEXTURE_2D, boundBefore);
    page.size = { width: image.width, height: image.height };
  }

  /** Scale from CSS to texture pixels, reduced when the texture would exceed the GPU limit. */
  function textureScale(css: Size): number {
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const longest = Math.max(css.width, css.height) * pixelRatio;
    if (longest <= limit) return pixelRatio;
    if (!warnedClamp) { warnedClamp = true; console.warn(`le-pli: page texture would be ${Math.round(longest)}px, over the GPU limit of ${limit}px; it is scaled down`); }
    return (pixelRatio * limit) / longest;
  }

  function configureTexture(): void {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** One html-in-canvas paint pass: the browser calls this whenever a drawable page changed, or after requestPaint(). */
  function paint(): void {
    const boundBefore = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    const updated: Page[] = [];
    for (const page of pages.values()) {
      if (page.backend !== 'html-in-canvas' || !page.el.isConnected) continue;
      const css = page.place();
      const width = Math.round(css.width * pixelRatio), height = Math.round(css.height * pixelRatio);
      if (width <= 0 || height <= 0) { freeTexture(page); continue; }
      try {
        if (!page.texture || page.size.width !== width || page.size.height !== height) {
          page.texture ??= gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, page.texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          configureTexture();
          page.size = { width, height };
        }
        uploadElement(gl, page.texture!, page.el);
      } catch (e) { console.error('le-pli: html-in-canvas capture failed', e); continue; }
      if (painted.has(page)) updated.push(page); else painted.add(page);
    }
    gl.bindTexture(gl.TEXTURE_2D, boundBefore);
    const resolve = waiting; waiting = [];
    for (const done of resolve) done();
    for (const page of updated) page.onupdate?.();
    capturer.onaftercapture?.();
  }

  const owner: Owner = {
    async capture(page) {
      if (page.backend === 'html-in-canvas') {
        await new Promise<void>(done => { waiting.push(done); (canvas as HicCanvas).requestPaint(); });
        return;
      }
      const css = page.place();
      if (css.width <= 0 || css.height <= 0) { freeTexture(page); return; }
      const styles = await prepareCss(page.el.ownerDocument);
      // Fonts inside the SVG image load late in Chromium: warm up once before the first real capture.
      await (fontsWarm ??= warmUp(page.el, styles));
      const image = await renderToImage(page.el, { scale: textureScale(css), css: styles });
      if (!page.released) upload(page, image);
    },
    release(page) {
      page.released = true;
      page.unwatch?.(); page.unwatch = undefined;
      freeTexture(page);
      if (pages.get(page.el) === page) pages.delete(page.el);
      if (unwatchStyles && !fallbackPages().length) { unwatchStyles(); unwatchStyles = undefined; }
    },
  };

  const capturer: Capturer = {
    onaftercapture: null,
    add(el, o) {
      let page = pages.get(el);
      if (page) { page.configure(o); return page; }
      page = new Page(el, owner);
      pages.set(el, page);
      page.configure(o);
      if (hic && isCanvasDescendant(el, canvas)) {
        page.backend = 'html-in-canvas';
        el.setAttribute('drawable', '');
        canvas.setAttribute('content', 'drawable');
        (canvas as HicCanvas).onpaint = paint;
      } else {
        const watched = page;
        page.unwatch = watchElement(el, () => { void watched.refresh(); });
        unwatchStyles ??= watchStyles(el.ownerDocument, () => {
          invalidateCss(el.ownerDocument);
          for (const p of fallbackPages()) if (p.el.isConnected) void p.refresh();
        });
      }
      page.ready = page.capture();
      return page;
    },
    dispose() {
      for (const page of [...pages.values()]) owner.release(page);
      if (hic && (canvas as HicCanvas).onpaint === paint) (canvas as HicCanvas).onpaint = null;
      const resolve = waiting; waiting = [];
      for (const done of resolve) done();
    },
  };
  return capturer;
}
