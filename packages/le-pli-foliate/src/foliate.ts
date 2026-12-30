// The one file that knows foliate-js (its README: the API may change at any time). It opens books, has their sections laid
// out by foliate's own renderers, off to the side, and answers for places in a book: links, contents, CFI.
import { cleanCss, pageCss, sanitize } from './sanitize';

export interface TocItem { label: string; href: string; subitems?: TocItem[] | null }
/** A book as foliate-js gives it (its "book interface"), as far as it is used here. */
export interface FoliateBook {
  sections: FoliateSection[];
  toc?: TocItem[] | null;
  dir?: string | null;
  metadata?: Record<string, unknown>;
  rendition?: { layout?: string; spread?: string; viewport?: unknown };
  resolveHref?(href: string): Resolved | null | Promise<Resolved | null>;
  resolveCFI?(cfi: string): Resolved;
  splitTOCHref?(href: string): unknown;
  getTOCFragment?(doc: Document, id: unknown): Node | null;
  isExternal?(href: string): boolean;
  transformTarget?: EventTarget;
  destroy?(): void;
}
export interface FoliateSection {
  id?: unknown; size?: number; linear?: string | null; cfi?: string; pageSpread?: string;
  load(): unknown; unload?(): void; resolveHref?(href: string): string;
}
/** A place: a section and, given its document, where in it (an element, a range, or a fraction of it). */
export interface Resolved { index: number; anchor?: ((doc: Document) => Node | Range | number | null) | number }

/** What the pages are set for, CSS px, and the styles of the reader's own. */
export interface Geometry { width: number; height: number; side: number; top: number; bottom: number }

type Paginator = HTMLElement & {
  open(book: object): void; goTo(target: { index: number; anchor: number }): Promise<void>; setStyles?(css: string | [string, string]): void;
  getContents(): { doc: Document }[]; destroy(): void; readonly pages: number; readonly size: number;
};
/** A section as foliate has laid it out: only until the next one is. */
export interface Setting { doc: Document; pages: number; step: number; fixed: { width: number; height: number } | null }

const isBook = (source: unknown): source is FoliateBook => Array.isArray((source as FoliateBook | null)?.sections);
export const isFixed = (book: FoliateBook): boolean => book.rendition?.layout === 'pre-paginated';
export const isLinear = (section: FoliateSection): boolean => section.linear !== 'no';

export async function openSource(source: File | Blob | URL | string | FoliateBook): Promise<{ book: FoliateBook; own: boolean }> {
  if (isBook(source)) return { book: source, own: false };
  let file: Blob;
  if (source instanceof Blob) file = source;
  else {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`le-pli-foliate: ${String(source)}: HTTP ${res.status}`);
    file = new File([await res.blob()], new URL(res.url).pathname);
  }
  // (foliate asks a file for its name to tell its kind.)
  if (!(file instanceof File)) file = new File([file], '', { type: file.type });
  if (await file.slice(0, 5).text() === '%PDF-') throw new Error('le-pli-foliate: PDF is not supported');
  const { makeBook } = await import('foliate-js/view.js');
  return { book: await makeBook(file) as FoliateBook, own: true };
}

/** The sections of a book, cleaned of everything that runs before a browser renders any of it. Kept loaded until `close`: the pages show their pictures. */
export class Sections {
  readonly #cleaned = new Map<number, Promise<string>>();
  readonly #styles = (e: Event): void => {
    const detail = (e as CustomEvent<{ type: string; data: unknown }>).detail;
    if (detail.type === 'text/css') detail.data = Promise.resolve(detail.data).then(css => (typeof css === 'string' ? cleanCss(pageCss(css)) : css));
  };
  constructor(readonly book: FoliateBook) { book.transformTarget?.addEventListener('data', this.#styles); }

  load(index: number): Promise<string> {
    let url = this.#cleaned.get(index);
    if (!url) this.#cleaned.set(index, url = this.#clean(index));
    return url;
  }
  async #clean(index: number): Promise<string> {
    let text = '', type = '';
    try {
      const src = await this.book.sections[index].load();
      if (typeof src !== 'string') throw new Error('this kind of book (PDF) is not supported');
      const blob = await (await fetch(src)).blob();
      text = await blob.text(); type = blob.type;
    } catch (e) { console.warn(`le-pli-foliate: section ${index} could not be loaded; it is left out`, e); }
    const lang = this.book.metadata?.language, clean = sanitize(text, type, typeof lang === 'string' ? lang : Array.isArray(lang) ? String(lang[0]) : '');
    return URL.createObjectURL(new Blob([clean], { type: 'application/xhtml+xml' }));
  }
  close(): void {
    this.book.transformTarget?.removeEventListener('data', this.#styles);
    for (const [index, url] of this.#cleaned) { void url.then(u => URL.revokeObjectURL(u)); this.book.sections[index].unload?.(); }
    this.#cleaned.clear();
  }
}

/** The end of the next frame (or a moment later: a tab not seen has none). */
const frame = (): Promise<void> => new Promise(done => { const late = setTimeout(done, 100); requestAnimationFrame(() => setTimeout(() => { clearTimeout(late); done(); })); });

/** foliate's renderer for a book, out of sight, set for pages of one size. One section at a time; for another size or style, another one. */
export async function createSetter(sections: Sections, page: Geometry, styles: string): Promise<{ set(index: number): Promise<Setting>; dispose(): void }> {
  const { book } = sections, fixed = isFixed(book), name = fixed ? 'foliate-fxl' : 'foliate-paginator';
  // (Not loaded again if the site uses foliate itself: a second definition of the element would throw.)
  if (!customElements.get(name)) await (fixed ? import('foliate-js/fixed-layout.js') : import('foliate-js/paginator.js'));
  const box = document.createElement('div'), el = document.createElement(name) as Paginator;
  box.setAttribute('aria-hidden', 'true'); box.inert = true;
  box.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;contain:strict;visibility:hidden;pointer-events:none';
  // One column to a page. foliate counts its gap from what is left of the element's width after it: with these the step
  // from page to page is exactly the page's width, and the gap between columns is the two margins at the spine and the edge.
  const gap = 2 * page.side, height = page.height - page.top - page.bottom;
  el.style.cssText = `position:absolute;left:0;top:0;width:${page.width + (fixed ? 0 : gap)}px;height:${fixed ? page.height : height}px`;
  for (const [k, v] of Object.entries({ gap: `${(100 * gap) / (page.width + gap)}%`, margin: '0px', 'max-inline-size': '100000px', 'max-block-size': '100000px', 'max-column-count': '1' })) el.setAttribute(k, v);
  // Where the reader is, is not foliate's to say here: it would only put a selection into the hidden frame.
  box.addEventListener('relocate', e => e.stopImmediatePropagation(), true);
  box.addEventListener('load', e => {
    const doc = (e as CustomEvent<{ doc?: Document } | undefined>).detail?.doc;
    if (!doc || fixed) return;
    doc.documentElement.style.setProperty('--lpf-vw', `${page.width / 100}px`); doc.documentElement.style.setProperty('--lpf-vh', `${page.height / 100}px`);
  }, true);
  box.append(el); document.body.append(box);
  el.open({
    dir: book.dir, transformTarget: book.transformTarget, rendition: { ...book.rendition, spread: 'none' },
    sections: book.sections.map((s, i) => ({ linear: s.linear, size: s.size, load: () => sections.load(i) })),
  });
  if (styles) el.setStyles?.(styles);
  // foliate sets its pages again when it first hears of its size, a frame from now, and fails if a section is just loading.
  await frame();
  return {
    async set(index) {
      await el.goTo({ index, anchor: 0 });
      const doc = el.getContents()[0]?.doc;
      if (!doc?.body) throw new Error(`section ${index} was not laid out`);
      if (fixed) { const s = (doc.defaultView!.frameElement as HTMLElement).style; return { doc, pages: 1, step: page.width, fixed: { width: parseFloat(s.width) || page.width, height: parseFloat(s.height) || page.height } }; }
      // Fonts move the text: foliate counts its pages again once they are there (it asked first, so it is told first).
      do await doc.fonts.ready; while (doc.fonts.status === 'loading');
      return { doc, pages: Math.max(0, el.pages - 2), step: el.size, fixed: null };
    },
    // foliate looks at its document once more in the frame after its styles were set, and fails if it is gone by then. (It also
    // cannot be destroyed before it has shown anything.)
    dispose() { void frame().then(() => { try { el.destroy(); } catch { /* nothing shown yet */ } box.remove(); }); },
  };
}

/** Places: what a link, an entry of the contents, a CFI or a fraction of a section stands for. */
export async function createPlaces(book: FoliateBook): Promise<{
  resolve(target: string | { index: number; fraction?: number }): Promise<Resolved | null>;
  cfi(index: number, range: Range): string;
  tocItem(index: number, range: Range): TocItem | null;
}> {
  const [CFI, { TOCProgress }] = await Promise.all([import('foliate-js/epubcfi.js'), import('foliate-js/progress.js')]);
  const progress = new TOCProgress();
  if (book.toc?.length && book.splitTOCHref && book.getTOCFragment) {
    try { await progress.init({ toc: book.toc, ids: book.sections.map(s => s.id), splitHref: h => book.splitTOCHref!(h), getFragment: (d, id) => book.getTOCFragment!(d, id) }); } catch (e) { console.warn('le-pli-foliate: contents without places', e); }
  }
  return {
    async resolve(target) {
      try {
        const place = typeof target !== 'string' ? { index: target.index, anchor: target.fraction ?? 0 }
          : !CFI.isCFI.test(target) ? await book.resolveHref?.(target) ?? null
          : book.resolveCFI ? book.resolveCFI(target) : fromFake(target);
        return place && book.sections[place.index] ? place : null;
      } catch (e) { console.warn(`le-pli-foliate: no such place: ${String(target)}`, e); return null; }
    },
    cfi: (index, range) => CFI.joinIndir(book.sections[index].cfi ?? CFI.fake.fromIndex(index), CFI.fromRange(range)),
    tocItem(index, range) { try { return (progress.getProgress(index, range) as TocItem | undefined) ?? null; } catch { return null; } },
  };
  /** Books without a package document (FB2, MOBI): foliate numbers their sections itself. */
  function fromFake(cfi: string): Resolved {
    const parts = CFI.parse(cfi) as unknown[] & { parent?: unknown[] };
    const index = CFI.fake.toIndex((parts.parent ?? parts).shift());
    return { index, anchor: doc => CFI.toRange(doc, parts) };
  }
}
