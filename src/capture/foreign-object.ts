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

const cssCache = new WeakMap<Document, Promise<string>>();

/** All stylesheets of the document as one string, with url() resources inlined. Cached per document. */
export function prepareCss(doc: Document = document): Promise<string> {
  let p = cssCache.get(doc);
  if (!p) {
    p = (async () => {
      let out = '';
      for (const sheet of doc.styleSheets) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; } // cross-origin sheet without CORS
        out += await inlineCssUrls([...rules].map(r => r.cssText).join('\n'), sheet.href || doc.baseURI);
      }
      return out;
    })();
    cssCache.set(doc, p);
  }
  return p;
}

/** Drops the cached stylesheet text; call after the document's styles changed. */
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

const links = (root: Element): HTMLElement[] => [...(root.matches('a[href]') ? [root] : []), ...root.querySelectorAll('a[href]')] as HTMLElement[];

/** Renders `el` into an image of its border box × `scale`. Usable as a WebGL texture source. */
export async function renderToImage(el: HTMLElement, opts: { scale: number; css: string }): Promise<HTMLImageElement> {
  const { scale, css } = opts;
  const { width, height } = el.getBoundingClientRect();
  const clone = el.cloneNode(true) as HTMLElement;
  const src = el.querySelectorAll('img'), dst = clone.querySelectorAll('img');
  await Promise.all([...src].map(async (im, i) => {
    const data = await toDataUrl(im.currentSrc || im.src);
    if (data) { dst[i].setAttribute('src', data); dst[i].removeAttribute('srcset'); }
  }));
  // Inside an SVG image <a href> is not a link (Chromium, WebKit), so the UA rule for links (colour, underline) is lost: carry it over.
  const cloned = links(clone);
  links(el).forEach((a, i) => { const cs = getComputedStyle(a); cloned[i].style.color = cs.color; cloned[i].style.textDecoration = cs.textDecoration; });
  clone.style.margin = '0';
  const xhtml = new XMLSerializer().serializeToString(clone);
  const style = `<style xmlns="${XHTML}">${css.replace(/</g, '\\3c ')}</style>`;
  const w = width * scale, h = height * scale;
  // viewBox scaling is the most faithful, but WebKit ignores it for layered foreignObject content; CSS zoom is the closest substitute there.
  const svg = scale === 1 || await viewBoxScales()
    ? `<svg xmlns="${SVG}" width="${w}" height="${h}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%">${style}${xhtml}</foreignObject></svg>`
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
