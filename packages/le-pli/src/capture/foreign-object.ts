// Fallback capture for browsers without HTML-in-Canvas: the element is cloned into an SVG <foreignObject>,
// the document's stylesheets are embedded once (resources inlined), and the SVG is decoded as an image.

const XHTML = 'http://www.w3.org/1999/xhtml';
const SVG = 'http://www.w3.org/2000/svg';

const dataUrls = new Map<string, Promise<string | null>>();
const warned = new Set<string>();

/** Fetches a resource as a data URL. A failed download resolves to null (warned once per URL), never rejects. */
function toDataUrl(url: string): Promise<string | null> {
  let p = dataUrls.get(url);
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      } catch (e) {
        if (!warned.has(url)) { warned.add(url); console.warn(`le-pli: could not inline ${url} (${(e as Error).message}); it will be missing from the capture`); }
        return null;
      }
    })();
    dataUrls.set(url, p);
  }
  return p;
}

async function inlineCssUrls(css: string, base: string): Promise<string> {
  const jobs: Promise<[string, string | null]>[] = [];
  css.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, _quote, url: string) => {
    if (!url.startsWith('data:') && !url.startsWith('#')) jobs.push(toDataUrl(new URL(url, base).href).then(d => [match, d]));
    return match;
  });
  for (const [match, data] of await Promise.all(jobs)) if (data) css = css.split(match).join(`url("${data}")`);
  return css;
}

/** Rules of one stylesheet as text: @import followed, media respected, url() resources inlined. */
async function sheetText(sheet: CSSStyleSheet, base: string): Promise<string> {
  if (sheet.disabled) return '';
  let rules: CSSRuleList;
  try { rules = sheet.cssRules; } catch {
    // Cross-origin sheet without CORS: its rules cannot be read.
    const url = sheet.href ?? '(inline)';
    if (!warned.has(url)) { warned.add(url); console.warn(`le-pli: cannot read stylesheet ${url} (cross-origin without CORS); it will be missing from the capture`); }
    return '';
  }
  const own = sheet.href || base;
  let plain = '', out = '';
  const flush = async (): Promise<void> => { if (plain) { out += await inlineCssUrls(plain, own); plain = ''; } };
  for (const rule of rules) {
    if (rule instanceof CSSImportRule) {
      // An @import only works at the top of a sheet, which concatenation would break: splice the imported rules in instead.
      await flush();
      if (rule.styleSheet) out += wrapMedia(await sheetText(rule.styleSheet, own), rule.media.mediaText);
    } else plain += rule.cssText + '\n';
  }
  await flush();
  return wrapMedia(out, sheet.media.mediaText);
}
const wrapMedia = (css: string, media: string): string => (css && media && media !== 'all' ? `@media ${media}{${css}}` : css);

const sheets = (doc: Document): CSSStyleSheet[] => [...doc.styleSheets, ...doc.adoptedStyleSheets];

/** Cheap fingerprint of the document's stylesheets: catches added or removed sheets and rules, including insertRule(). */
function signature(doc: Document): string {
  return sheets(doc).map(s => { let n = -1; try { n = s.cssRules.length; } catch { /* unreadable */ } return `${n}${s.disabled ? 'd' : ''}${s.media.mediaText}`; }).join('|');
}

const cssCache = new WeakMap<Document, { signature: string; css: Promise<string> }>();

/** All stylesheets of the document as one string, with url() resources inlined. Cached until the stylesheets change. */
export function prepareCss(doc: Document = document): Promise<string> {
  const now = signature(doc), cached = cssCache.get(doc);
  if (cached && cached.signature === now) return cached.css;
  const css = (async () => {
    let out = '';
    for (const sheet of sheets(doc)) out += await sheetText(sheet, doc.baseURI);
    return out;
  })();
  cssCache.set(doc, { signature: now, css });
  css.catch(() => { if (cssCache.get(doc)?.css === css) cssCache.delete(doc); }); // never keep a failure
  return css;
}

/** Drops the cached stylesheet text; call after the document's styles changed in a way the fingerprint cannot see. */
export function invalidateCss(doc: Document = document): void {
  cssCache.delete(doc);
}

function decode(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return img.decode().then(() => img);
}

// Feature test, run once: does viewBox scaling reach foreignObject content? (a 1x1 box must fill a 2x2 image)
// The box is positioned on purpose: WebKit scales plain blocks but not elements that get their own layer.
let viewBoxProbe: Promise<boolean> | undefined;
const viewBoxScales = (): Promise<boolean> => (viewBoxProbe ??= (async () => {
  try {
    const img = await decode(`<svg xmlns="${SVG}" width="2" height="2" viewBox="0 0 1 1"><foreignObject width="100%" height="100%"><div xmlns="${XHTML}" style="position:relative;overflow:hidden;width:1px;height:1px;background:#000"></div></foreignObject></svg>`);
    const c = document.createElement('canvas'); c.width = c.height = 2;
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0);
    return ctx.getImageData(1, 1, 1, 1).data[3] > 200;
  } catch { return false; }
})());

/**
 * The element's border box in CSS pixels as laid out, ancestor transforms not counted, and not rounded:
 * offsetWidth rounds a page 492.5 px wide to 493, and a clone laid out that much wider or narrower breaks its lines
 * elsewhere. Falls back to offsetWidth where the computed size is no length (display: inline, contents, none).
 */
export function layoutSize(el: HTMLElement): { width: number; height: number } {
  const cs = getComputedStyle(el), px = (v: string): number => parseFloat(v) || 0;
  let width = parseFloat(cs.width), height = parseFloat(cs.height);
  const offset = { width: el.offsetWidth, height: el.offsetHeight };
  if (!Number.isFinite(width) || !Number.isFinite(height)) return offset;
  if (cs.boxSizing !== 'border-box') {
    width += px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth);
    height += px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
  }
  // The same box, rounded: a bigger difference means the computed size is not the box (a scrollbar, an odd display).
  return Math.abs(width - offset.width) < 1 && Math.abs(height - offset.height) < 1 ? { width, height } : offset;
}

// ---- open shadow roots: an SVG has none, so their content takes the place of their host's children ----
const ROOT = 'data-le-pli-root';
/** Text of a root's sheet, kept while the sheet has the same rules (pages of one chapter share theirs). */
const rootCss = new WeakMap<CSSStyleSheet, { rules: number; css: Promise<string> }>();
function rootSheetText(sheet: CSSStyleSheet, base: string): Promise<string> {
  const rules = sheet.cssRules.length, known = rootCss.get(sheet);
  if (known?.rules === rules) return known.css;
  const css = sheetText(sheet, base);
  rootCss.set(sheet, { rules, css });
  return css;
}
/** Every element of the page beside its copy, roots included; `roots` gets each shadow root found, in the order numbered. */
function pairs(src: Element, dst: Element, roots: ShadowRoot[], out: [Element, Element][] = []): [Element, Element][] {
  out.push([src, dst]);
  const root = src.shadowRoot;
  const slotted = src.localName === 'slot' ? (src as HTMLSlotElement).assignedNodes?.() ?? [] : [];
  const from: Node[] = root ? [...root.childNodes] : slotted.length ? slotted : [...src.childNodes];
  if (root) { dst.setAttribute(ROOT, String(roots.length)); roots.push(root); }
  if (root || slotted.length) dst.replaceChildren(...from.map(n => n.cloneNode(true)));
  const to = [...dst.childNodes];
  from.forEach((n, i) => {
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    // (A root's own styles go into the common sheet, confined to it; here they would reach the whole picture.)
    if (n.getRootNode() instanceof ShadowRoot && (n as Element).localName === 'style' && root) (to[i] as Element).remove();
    else pairs(n as Element, to[i] as Element, roots, out);
  });
  return out;
}
/** The document's styles kept out of the roots (`@scope`); fonts and animations have to stay outside of it. */
let kept: { css: string; out: string } | null = null;
function outsideRoots(css: string): string {
  if (typeof (globalThis as { CSSScopeRule?: unknown }).CSSScopeRule === 'undefined') return css; // an older browser: the styles mix
  if (kept?.css !== css) {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
    let own = '', common = '';
    for (const r of sheet.cssRules) if (r instanceof CSSStyleRule || r instanceof CSSGroupingRule) own += r.cssText + '\n'; else common += r.cssText + '\n';
    kept = { css, out: `${common}@scope (svg) to ([${ROOT}] > *) {${own}}` };
  }
  return kept.out;
}
async function insideRoots(roots: readonly ShadowRoot[]): Promise<string> {
  const scoped = typeof (globalThis as { CSSScopeRule?: unknown }).CSSScopeRule !== 'undefined';
  const texts = await Promise.all(roots.map(async (root, i) => {
    const css = (await Promise.all([...root.styleSheets, ...root.adoptedStyleSheets].map(s => rootSheetText(s, root.ownerDocument.baseURI)))).join('');
    const own = css.replace(/:host\(([^()]*)\)/g, `[${ROOT}="${i}"]:is($1)`).replace(/:host(?![\w(-])/g, `[${ROOT}="${i}"]`);
    return own && (scoped ? `@scope ([${ROOT}="${i}"]) {${own}}` : own);
  }));
  return texts.join('\n');
}

/** Renders `el` into an image of its border box × `scale`. Usable as a WebGL texture source. */
export async function renderToImage(el: HTMLElement, opts: { scale: number; css: string }): Promise<HTMLImageElement> {
  const { scale } = opts;
  // Layout size, not getBoundingClientRect(): ancestor transforms must not change what is captured.
  const { width, height } = layoutSize(el);
  const clone = el.cloneNode(true) as HTMLElement, roots: ShadowRoot[] = [], all = pairs(el, clone, roots);
  // Inside an SVG image <a href> is not a link (Chromium, WebKit), so the UA rule for links (colour, underline) is lost: carry it over.
  for (const [a, copy] of all) if (a.matches('a[href]')) { const cs = getComputedStyle(a), s = (copy as HTMLElement).style; s.color = cs.color; s.textDecoration = cs.textDecoration; }
  const css = roots.length ? outsideRoots(opts.css) + '\n' + await insideRoots(roots) : opts.css;
  await Promise.all(all.map(async ([src, dst]) => {
    if (src.localName === 'img') {
      const url = (src as HTMLImageElement).currentSrc || (src as HTMLImageElement).src, data = url && await toDataUrl(url);
      if (data) { dst.setAttribute('src', data); dst.removeAttribute('srcset'); }
    } else if (src.localName === 'image' && src.namespaceURI === SVG) { // a picture inside an inline SVG
      const url = (src as SVGImageElement).href.baseVal, data = url && !url.startsWith('data:') && await toDataUrl(new URL(url, src.baseURI).href);
      if (data) { dst.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); dst.setAttribute('href', data); }
    }
  }));
  // The clone stands alone in the SVG: pin the box the element got from its surroundings (percent sizes, flex,
  // positioning, and its display: a custom element made a block by a rule the clone does not see — a parent's
  // selector, a shadow root's ::slotted — would fall back to inline and ignore its size).
  const own = getComputedStyle(el), positioned = own.position !== 'static';
  const display = own.display === 'inline' ? 'inline-block' : own.display;
  Object.assign(clone.style, {
    display, margin: '0', boxSizing: 'border-box', width: `${width}px`, height: `${height}px`, flex: 'none', float: 'none',
    transform: 'none', inset: 'auto', position: positioned ? 'relative' : 'static', // stay a containing block if it was one
  });
  // Custom properties the element inherits from its ancestors (a theme, a component's sizes) are lost with them.
  for (let i = 0; i < own.length; i++) { const name = own[i]; if (name.startsWith('--') && !clone.style.getPropertyValue(name)) clone.style.setProperty(name, own.getPropertyValue(name)); }
  const xhtml = new XMLSerializer().serializeToString(clone);
  // The stylesheet text is XML character data here: escape it, or one "&" (CSS nesting, a URL) makes the SVG undecodable.
  const style = `<style xmlns="${XHTML}">${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>`;
  // Whole pixels for the image (a fractional box is not cut short: the image reaches past it by less than a pixel).
  const w = Math.ceil(width * scale - 1e-6), h = Math.ceil(height * scale - 1e-6);
  // viewBox scaling is the most faithful, but WebKit ignores it for layered foreignObject content; CSS zoom is the closest substitute there.
  const svg = scale === 1 || await viewBoxScales()
    ? `<svg xmlns="${SVG}" width="${w}" height="${h}" viewBox="0 0 ${w / scale} ${h / scale}"><foreignObject width="100%" height="100%">${style}${xhtml}</foreignObject></svg>`
    : `<svg xmlns="${SVG}" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${style}<div xmlns="${XHTML}" style="width:${width}px;height:${height}px;zoom:${scale}">${xhtml}</div></foreignObject></svg>`;
  return decode(svg);
}

/**
 * Fonts inside an SVG image finish loading after decode() (Chromium), so the first capture can lack them.
 * Renders once and waits until the picture stops changing, for 1.6 s at most.
 */
export async function warmUp(el: HTMLElement, css: string): Promise<void> {
  const img = await renderToImage(el, { scale: 1, css });
  if (!img.width || !img.height) return;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const checksum = (): number => {
    ctx.clearRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 16) s = (s + d[i] * (i % 251 + 1)) | 0;
    return s;
  };
  let prev = checksum(), same = 0;
  for (let i = 0; i < 40 && same < 3; i++) {
    await new Promise(r => setTimeout(r, 40));
    const s = checksum(); same = s === prev ? same + 1 : 0; prev = s;
  }
}
