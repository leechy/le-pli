import { invalidateCss, layoutSize, prepareCss, renderToImage, warmUp } from './foreign-object';
import { isCanvasDescendant, supportsHtmlInCanvas, uploadElement, type HicCanvas } from './html-in-canvas';
import { computeRect } from './placement';
import { watchElement, watchStyles } from './watch';
import { PAGE_NEEDED, PAGE_RELEASED } from './types';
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
  /** Fonts are known to be inside this page's fallback image. */
  warm = false;
  /** Stops change detection (foreignObject path only). */
  unwatch: (() => void) | undefined;
  private running: Promise<void> | undefined;
  private again = false;

  constructor(readonly el: HTMLElement, private readonly owner: Owner) {}

  configure(o: AddOptions): void {
    this.index = o.index; this.sheet = o.sheet; this.fit = o.fit ?? 'layout'; this.align = o.align;
    this.place();
  }

  /** Element layout size in CSS pixels (ancestor transforms do not count); also updates `rect`. */
  place(): Size {
    const css = layoutSize(this.el);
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
    if (this.released || !this.el.isConnected) return; // a detached element keeps the texture it has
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
  const supported = supportsHtmlInCanvas(gl), hic = supported && options.backend !== 'foreign-object';
  const pages = new Map<HTMLElement, Page>();
  /** Resolvers of html-in-canvas captures waiting for the next paint pass. */
  let waiting: (() => void)[] = [];
  /** Pages that have been through a paint pass; what happens to them later counts as an update. */
  const painted = new WeakSet<Page>();
  /** Stops watching the document's stylesheets; set while at least one fallback page exists. */
  let unwatchStyles: (() => void) | undefined;
  let warnedClamp = false;
  const fallbackPages = (): Page[] => [...pages.values()].filter(p => p.backend === 'foreign-object');
  // Read live: browser zoom or a move to another monitor changes it, and html-in-canvas always rasterises at this ratio.
  const pixelRatio = (): number => devicePixelRatio;
  const textureLimit = (): number => gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  function freeTexture(page: Page): void {
    if (page.texture) gl.deleteTexture(page.texture);
    page.texture = null; page.size = EMPTY;
  }

  /**
   * True when a texture the browser has just painted a page into holds nothing at all. HTML-in-Canvas is young: some
   * browsers (seen on Android phones) report success and paint nothing. One row across the middle answers for nearly
   * every page and is cheap enough to read after every paint; only when that row is empty is the whole texture read,
   * so that a page which simply has nothing across its middle is not taken for an empty one.
   */
  let probe: WebGLFramebuffer | null = null, pixels = new Uint8Array(0);
  function cameOutEmpty(page: Page): boolean {
    const { width, height } = page.size;
    // Reading pixels goes through the read framebuffer and, if one is bound, a pixel pack buffer: both are the host's.
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null;
    probe ??= gl.createFramebuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, probe);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, page.texture, 0);
    const blank = (y: number, rows: number): boolean => {
      const size = width * rows * 4;
      if (pixels.length < size) pixels = new Uint8Array(size);
      gl.readPixels(0, y, width, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      for (let i = 3; i < size; i += 4) if (pixels[i]) return false;
      return true;
    };
    const empty = gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && blank(height >> 1, 1) && blank(0, height);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    return empty;
  }

  function configureTexture(): void {
    // Mip levels: a sheet seen small, or out of focus, reads coarser copies (the renderer's depth of field).
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Runs `work` with UNPACK_FLIP_Y off, then restores the renderer's texture binding and flip flag. Row 0 is the top of the page. */
  function withCleanState(work: () => void): void {
    const boundBefore = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    const flipBefore = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try { work(); } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipBefore);
      gl.bindTexture(gl.TEXTURE_2D, boundBefore);
    }
  }

  function upload(page: Page, image: HTMLImageElement): void {
    withCleanState(() => {
      const fresh = !page.texture;
      page.texture ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, page.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (fresh) configureTexture();
      gl.generateMipmap(gl.TEXTURE_2D);
    });
    page.size = { width: image.width, height: image.height };
  }

  let warnedEmpty = false;
  /** Pages that are inside capture() right now, waiting for a paint pass. */
  const capturing = new Set<Page>();
  /** Scale from CSS to texture pixels, reduced when the texture would exceed the GPU limit. */
  function textureScale(css: Size): number {
    const limit = textureLimit(), ratio = pixelRatio();
    const longest = Math.max(css.width, css.height) * ratio;
    if (longest <= limit) return ratio;
    if (!warnedClamp) { warnedClamp = true; console.warn(`le-pli: page texture would be ${Math.round(longest)}px, over the GPU limit of ${limit}px; it is scaled down`); }
    return (ratio * limit) / longest;
  }

  /** Starts change detection for a page on the foreignObject path. */
  function watch(page: Page): void {
    page.unwatch ??= watchElement(page.el, () => { void page.refresh(); });
    unwatchStyles ??= watchStyles(page.el.ownerDocument, () => {
      invalidateCss(page.el.ownerDocument);
      for (const p of fallbackPages()) void p.refresh();
    });
  }

  /** Pages whose picture was asked for: the next paint pass takes them whether or not they changed. */
  const asked = new Set<Page>();
  /** One html-in-canvas paint pass: the browser calls this whenever a drawable page changed, or after requestPaint(). */
  function paint(e?: Event & { changedElements?: readonly Element[] }): void {
    // Only what changed is taken again: a page takes some milliseconds, and a pass comes for any one of them.
    const changed = e?.changedElements && [...e.changedElements];
    const stale = (page: Page): boolean => !changed || !page.texture || asked.has(page) || changed.some(el => el === page.el || page.el.contains(el));
    const updated: Page[] = [], demoted: Page[] = [], limit = textureLimit(), ratio = pixelRatio();
    withCleanState(() => {
      for (const page of pages.values()) {
        // (A page shown beside the canvas for the time being keeps the picture it has.)
        if (page.backend !== 'html-in-canvas' || !page.el.isConnected || !isCanvasDescendant(page.el, canvas)) continue;
        const known = painted.has(page); painted.add(page);
        const css = page.place();
        const width = Math.round(css.width * ratio), height = Math.round(css.height * ratio);
        if (width <= 0 || height <= 0) {
          if (page.texture) { freeTexture(page); if (known) updated.push(page); }
          continue;
        }
        if (Math.max(width, height) > limit) {
          // The browser rasterises at its own scale and cannot shrink: this page goes to the fallback, which can.
          freeTexture(page); page.backend = 'foreign-object'; demoted.push(page);
          continue;
        }
        try {
          const resized = !page.texture || page.size.width !== width || page.size.height !== height;
          if (!resized && !stale(page)) continue;
          if (resized) {
            page.texture ??= gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, page.texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            configureTexture();
            page.size = { width, height };
          }
          uploadElement(gl, page.texture!, page.el);
          if (cameOutEmpty(page)) {
            // Nothing was painted: do not show an empty page, capture this one the other way from now on.
            if (!warnedEmpty) { warnedEmpty = true; console.warn('le-pli: the browser painted an empty page into the canvas texture; using the foreignObject fallback for it'); }
            freeTexture(page); page.backend = 'foreign-object'; demoted.push(page);
            continue;
          }
          gl.bindTexture(gl.TEXTURE_2D, page.texture); gl.generateMipmap(gl.TEXTURE_2D);
        } catch (e) { console.error('le-pli: html-in-canvas capture failed', e); freeTexture(page); }
        if (known) updated.push(page);
      }
    });
    asked.clear();
    const resolve = waiting; waiting = [];
    // A demoted page must be recaptured by the fallback; one that is inside capture() itself continues there on its own.
    for (const page of demoted) { watch(page); if (!capturing.has(page)) void page.refresh(); }
    for (const done of resolve) done();
    for (const page of updated) page.onupdate?.();
    capturer.onaftercapture?.();
  }

  async function captureFallback(page: Page): Promise<void> {
    if (!page.el.isConnected) return;
    const css = page.place();
    if (css.width <= 0 || css.height <= 0) { freeTexture(page); return; }
    const doc = page.el.ownerDocument;
    await doc.fonts.ready;
    const styles = await prepareCss(doc);
    // Fonts inside the SVG image load late in Chromium, and each page may use different faces: warm up each page once.
    if (!page.warm) { await warmUp(page.el, styles); page.warm = true; }
    const image = await renderToImage(page.el, { scale: textureScale(css), css: styles });
    if (!page.released) upload(page, image);
  }

  const owner: Owner = {
    async capture(page) {
      if (page.backend === 'html-in-canvas') {
        // Nothing is painted for a canvas or page outside the document: resolve without a texture rather than hang.
        if (!canvas.isConnected || !page.el.isConnected) return;
        await page.el.ownerDocument.fonts.ready;
        if (page.released) return;
        capturing.add(page); asked.add(page);
        try { await new Promise<void>(done => { waiting.push(done); (canvas as HicCanvas).requestPaint(); }); } finally { capturing.delete(page); }
        if (page.backend === 'html-in-canvas' || page.released) return;
        // The paint pass moved this page to the fallback (too large): finish the capture there.
      }
      await captureFallback(page);
    },
    release(page) {
      page.released = true;
      page.unwatch?.(); page.unwatch = undefined;
      freeTexture(page); asked.delete(page);
      // The browser need not paint a page nobody asks for (unless it is taken again by then).
      if (pages.get(page.el) === page) { pages.delete(page.el); page.el.removeAttribute('drawable'); page.el.dispatchEvent(new Event(PAGE_RELEASED)); }
      if (unwatchStyles && !fallbackPages().length) { unwatchStyles(); unwatchStyles = undefined; }
    },
  };

  const capturer: Capturer = {
    onaftercapture: null,
    add(el, o) {
      let page = pages.get(el);
      if (page) { page.configure(o); return page; }
      // Pages nobody needs may be empty: whoever fills them does it now, before the first picture (see PAGE_NEEDED).
      el.dispatchEvent(new Event(PAGE_NEEDED));
      page = new Page(el, owner);
      pages.set(el, page);
      page.configure(o);
      if (hic && isCanvasDescendant(el, canvas)) {
        page.backend = 'html-in-canvas';
        el.setAttribute('drawable', '');
        canvas.setAttribute('content', 'drawable');
        (canvas as HicCanvas).onpaint = paint;
      } else {
        // A page inside the canvas has no layout of its own unless the canvas lays its children out; the fallback needs one.
        if (supported && isCanvasDescendant(el, canvas)) { el.setAttribute('drawable', ''); canvas.setAttribute('content', 'drawable'); }
        watch(page);
      }
      page.ready = page.capture();
      return page;
    },
    dispose() {
      for (const page of [...pages.values()]) owner.release(page);
      if (hic && (canvas as HicCanvas).onpaint === paint) (canvas as HicCanvas).onpaint = null;
      if (probe) { gl.deleteFramebuffer(probe); probe = null; }
      const resolve = waiting; waiting = [];
      for (const done of resolve) done();
    },
  };
  return capturer;
}
