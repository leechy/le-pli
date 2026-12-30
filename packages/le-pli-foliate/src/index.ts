// le-pli-foliate: a book opened and set in type by foliate-js, shown as the pages of a <le-pli>. Importing this touches no
// DOM and loads nothing of foliate-js: that happens in openBook().
import { PAGE_NEEDED, PAGE_RELEASED } from 'le-pli';
import type { LePliElement } from 'le-pli-element';
import { createPlaces, createSetter, isFixed, isLinear, openSource, Sections, type FoliateBook, type Geometry, type TocItem } from './foliate';
import { Fonts, Section } from './section';

export type { FoliateBook, FoliateSection, TocItem } from './foliate';

/** Where to go: a CFI, a link as the book's contents have it (`toc[i].href`), or a section and how far into it (0 to 1). */
export type Target = string | { index: number; fraction?: number };

export interface Location {
  /** The section (as the book counts them), the page in it (0-based), and how many it takes. */
  index: number; pageInSection: number; pagesInSection: number;
  /** The page of <le-pli> it is (0-based), and of how many so far: `complete` once the whole book has been laid out. */
  page: number; pageCount: number; complete: boolean;
  /** How far into the book, 0 to 1, by the amount of text: the same whatever the size of type. */
  fraction: number;
  /** To come back to: the place itself, whatever the size of the page and type. */
  cfi: string;
  tocItem: TocItem | null;
}

export interface OpenOptions {
  /** Styles of the reader's own, over the book's (font size, line height…). Fonts they name are to be in them (@font-face). */
  styles?: string;
  /** Margins of the page, as fractions of its width. Not for books with fixed pages. */
  margins?: { side?: number; top?: number; bottom?: number };
  /** Where to open the book. Default: its beginning. */
  start?: Target;
  /** The child of <le-pli> the book's pages go before (a back cover, say). Default: after all it has. */
  before?: Element | null;
  /** Told when the reader is elsewhere, and when the pages have been laid out anew. */
  onrelocate?: ((location: Location) => void) | null;
  /** A link out of the book was followed. Default: it is opened in a new tab. */
  onexternallink?: ((href: string) => void) | null;
}

export interface BookController {
  readonly book: FoliateBook;
  readonly toc: readonly TocItem[];
  /** Where the reader is; null when a page that is not the book's lies open (a cover). */
  readonly location: Location | null;
  onrelocate: ((location: Location) => void) | null;
  onexternallink: ((href: string) => void) | null;
  /** Leafs through to a place. False when there is none such (or it is outside the book's run of pages, as notes may be). */
  goTo(target: Target): Promise<boolean>;
  /** Other styles of the reader's own: the book is laid out anew, the reader stays at the same words. */
  setStyles(css: string): Promise<void>;
  /** Resolves when the whole book has been laid out. */
  readonly complete: Promise<void>;
  /** Takes the book's pages out of <le-pli> and lets go of the book. */
  dispose(): void;
}

const MARGINS = { side: 0.11, top: 0.13, bottom: 0.13 };
/** Pages ready past the reader's before anything is shown, and before more are asked for: what <le-pli> takes pictures of ahead. */
const AHEAD = 8;
/** A page being resized is laid out once it has stopped, ms. */
const RESIZED = 150;

const idle = (): Promise<void> => new Promise(done => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => done(), { timeout: 100 }); else setTimeout(done, 1); });

interface Spot { section: Section; n: number }

export async function openBook(el: LePliElement, source: File | Blob | URL | string | FoliateBook, options: OpenOptions = {}): Promise<BookController> {
  await customElements.whenDefined('le-pli');
  const { book, own } = await openSource(source), sections = new Sections(book), places = await createPlaces(book), fonts = new Fonts();
  const order = book.sections.flatMap((s, i) => (isLinear(s) ? [i] : [])), fixed = isFixed(book);
  if (!order.length) throw new Error('le-pli-foliate: the book has no pages');
  const margins = { ...MARGINS, ...options.margins };
  let styles = options.styles ?? '', disposed = false;

  // ---- the pages ----
  /** The book's own pages in <le-pli>, one after another, and what each of them shows (a blank one: null). */
  const pages: HTMLElement[] = [];
  let spots: (Spot | null)[] = [];
  /** Those with something in them now: <le-pli> says which it needs. */
  const filled = new Map<HTMLElement, Spot | null>();
  const wanted = new Set<HTMLElement>();
  const fill = (page: HTMLElement): void => {
    const spot = spots[pages.indexOf(page)] ?? null;
    const now = filled.get(page);
    if (filled.has(page) && now?.section === spot?.section && now?.n === spot?.n) return;
    filled.set(page, spot);
    if (!spot) { page.replaceChildren(); return; }
    const { host, root } = spot.section.render(spot.n);
    root.addEventListener('click', e => follow(e as MouseEvent, spot.section.index));
    page.replaceChildren(host);
  };
  const needed = (e: Event): void => { const page = e.currentTarget as HTMLElement; wanted.add(page); fill(page); };
  const released = (e: Event): void => { const page = e.currentTarget as HTMLElement; wanted.delete(page); filled.delete(page); page.replaceChildren(); };
  function addPage(into: Node[]): void {
    const page = document.createElement('le-pli-page');
    page.addEventListener(PAGE_NEEDED, needed); page.addEventListener(PAGE_RELEASED, released);
    pages.push(page); into.push(page);
  }
  const marker = (): Element | null => (options.before?.parentNode === el ? options.before : null);
  /** Where the book's pages begin among all of <le-pli>'s. */
  const offset = (): number => [...el.children].filter(c => c.localName === 'le-pli-page').indexOf(pages[0]);

  /** Puts so many pages into <le-pli>, and the reader at `page` of them (left out: where they are). */
  async function show(next: (Spot | null)[], page: number | null): Promise<void> {
    await atRest(); if (disposed) return;
    const before = offset(), old = pages.length, at = el.page - before;
    spots = next; placing = true;
    const more: Node[] = [];
    while (pages.length < Math.max(1, next.length)) addPage(more);
    if (more.length) { const last = pages[old - 1]; if (last) last.after(...more); else el.insertBefore(fragment(more), marker()); }
    for (const p of pages.splice(Math.max(1, next.length))) { wanted.delete(p); filled.delete(p); p.remove(); }
    for (const p of wanted) fill(p);
    // <le-pli> sees its new children in a microtask; the reader is put in place right after it, before anything is painted.
    await null; await null;
    const to = page !== null ? page + offset() : at >= old ? el.page + pages.length - old : null;
    if (to !== null && el.page !== to) el.page = to;
    placing = false;
  }
  /** While a page is in the air nothing is changed: it would fall. */
  const atRest = (): Promise<void> => new Promise(done => {
    if (!el.turning) { done(); return; }
    const check = (): void => { if (el.turning && !disposed) { setTimeout(check, 50); return; } done(); };
    check();
  });

  // ---- laying out ----
  let round = 0, ready: Section[] = [], complete = false;
  /** Those waiting for one more section to be there. */
  let grown: (() => void)[] = [];
  const grow = (): void => { const g = grown; grown = []; for (const f of g) f(); };
  /** Sections someone is on the way to: shown as soon as they are laid out. */
  const sought = new Set<number>();
  /** The place to keep when everything moves: set by going somewhere, dropped once the reader turns a page. */
  let kept: string | null = null;
  /** Pages are being added or taken away: a change of page is not the reader's. */
  let placing = false;
  /** Resolves when the book is laid out as far as the reader's place. */
  let placed: Promise<void> = Promise.resolve();
  let finish!: () => void, finished = new Promise<void>(r => { finish = r; });

  const geometry = (): Geometry => {
    const width = pages[0].offsetWidth, height = pages[0].offsetHeight;
    return fixed ? { width, height, side: 0, top: 0, bottom: 0 } : { width, height, side: Math.round(margins.side * width), top: Math.round(margins.top * width), bottom: Math.round(margins.bottom * width) };
  };
  let size = '';
  const sizeNow = (): string => `${pages[0].offsetWidth} ${pages[0].offsetHeight}`;
  /** What the pages show, section after section. In a book of fixed pages one that is to lie on the left or right does, after a blank one if need be. */
  function spotsOf(list: readonly Section[]): (Spot | null)[] {
    const out: (Spot | null)[] = [], from = Math.max(0, offset());
    for (const section of list) {
      const side = fixed && el.display === 'spread' ? book.sections[section.index].pageSpread : undefined;
      if ((side === 'left' || side === 'right') && ((out.length + from) % 2 === 1) !== (side === 'left')) out.push(null);
      for (let n = 0; n < section.pages; n++) out.push({ section, n });
    }
    return out;
  }
  const find = (index: number, n: number, list = spots): number => list.findIndex(s => s?.section.index === index && s.n === n);
  /** The page of a place, if its section has been laid out. One with no pages of its own gives way to the next. */
  function pageAt(place: { index: number; anchor?: unknown }, list: readonly Section[], among: (Spot | null)[]): number | null {
    let i = list.findIndex(s => s.index === place.index); if (i < 0) return null;
    const section = list[i];
    if (section.pages) {
      let anchor: Node | Range | number | null = 0;
      try { anchor = typeof place.anchor === 'function' ? place.anchor(section.doc) : place.anchor as number ?? 0; } catch (e) { console.warn('le-pli-foliate: a place that is not in its section', e); }
      return find(section.index, section.pageOf(anchor), among);
    }
    while (++i < list.length) if (list[i].pages) return find(list[i].index, 0, among);
    return among.length ? among.length - 1 : null;
  }

  /** Lays the book out for the size and styles as they are; `aim` says where the reader is to be. Resolves when they are there. */
  function layOut(aim: () => Target | null): Promise<void> {
    return (placed = new Promise<void>((done, failed) => { run(aim, done).then(done, failed); }));
  }
  async function run(aim: () => Target | null, done: () => void): Promise<void> {
    const mine = ++round, over = (): boolean => mine !== round || disposed;
    const page = geometry(); size = sizeNow(); complete = false;
    // Everything before the reader's place has to be laid out first: only then is it known which page it is on, and it
    // stays that page. What comes after is laid out while they read.
    let at: Target | null = null, place: Awaited<ReturnType<typeof places.resolve>> = null;
    const look = async (): Promise<number> => {
      const now = aim();
      if (now !== at) { at = now; place = now === null ? null : await places.resolve(now); if (now !== null && !place) console.warn('le-pli-foliate: no such place in the book', now); }
      return place ? order.indexOf(place.index) : 0;
    };
    const setter = await createSetter(sections, page, styles), list: Section[] = [];
    let there = false, shown = 0;
    const update = async (to: number | null): Promise<boolean> => {
      const next = spotsOf(list); shown = list.length;
      await show(next, to); if (over()) return false;
      ready = [...list]; grow();
      if (!there) { there = true; done(); tell(); }
      return true;
    };
    try {
      for (const [i, index] of order.entries()) {
        if (there) await idle(); if (over()) return;
        try { const section = await Section.take(index, await setter.set(index), page, fonts); if (over()) return; list.push(section); } catch (e) { if (over()) return; console.warn(`le-pli-foliate: section ${index} could not be laid out; it is left out`, e); }
        if (i === order.length - 1) break;
        if (!there) {
          // (They may have turned a page meanwhile.)
          if (i < await look()) continue;
          const next = spotsOf(list), to = place ? pageAt(place, list, next) : null;
          if (next.length - (to ?? Math.max(0, el.page - offset())) >= AHEAD && !await update(to)) return;
        // Each time pages are added <le-pli> takes its pictures anew: only when the reader comes near the end, or is to go there.
        } else if ((pages.length - (el.page - offset()) < AHEAD || sought.has(index)) && !await update(null)) return;
      }
      if (!there) { await look(); if (!await update(place ? pageAt(place, list, spotsOf(list)) : null)) return; }
      else if (shown < list.length && !await update(null)) return;
      complete = true; grow(); finish(); tell();
    } finally { setter.dispose(); }
  }
  /** Lays everything out anew with the reader at the same words. */
  function again(): Promise<void> {
    if (complete) finished = new Promise(r => { finish = r; });
    kept ??= location()?.cfi ?? null;
    // (Until the new pages are there the old ones can be turned.)
    return layOut(() => (kept ??= location()?.cfi ?? null));
  }

  // ---- places ----
  function location(): Location | null {
    const page = el.page - offset();
    // A blank page is at the place of the one after it.
    const n = spots[page] ? page : page + 1, spot = pages[page] ? spots[n] : null;
    if (!spot) return null;
    const { section } = spot, range = section.range(spot.n), start = range.cloneRange(); start.collapse(true);
    const sizes = book.sections.map(s => (isLinear(s) ? Math.max(1, s.size ?? 1) : 0)), total = sizes.reduce((a, b) => a + b, 0);
    const before = sizes.slice(0, section.index).reduce((a, b) => a + b, 0);
    return {
      index: section.index, pageInSection: spot.n, pagesInSection: section.pages, page: el.page, pageCount: el.pageCount, complete,
      fraction: (before + (sizes[section.index] * spot.n) / section.pages) / total,
      cfi: places.cfi(section.index, start), tocItem: places.tocItem(section.index, range),
    };
  }
  function tell(): void { if (disposed) return; const l = location(); if (l) controller.onrelocate?.(l); }
  async function goTo(target: Target): Promise<boolean> {
    const place = await places.resolve(target); if (!place || !order.includes(place.index)) return false;
    for (;;) {
      await placed; if (disposed) return false;
      const page = pageAt(place, ready, spots);
      if (page !== null && page >= 0) {
        going = typeof target === 'string' ? target : null;
        el.goToPage(page + offset());
        if (!el.turning) { kept = going; going = null; } // it is open already
        return true;
      }
      if (complete) return false;
      sought.add(place.index);
      await new Promise<void>(done => { grown.push(done); });
      sought.delete(place.index);
    }
  }
  /** On its way there by a jump: the place, to be kept on arrival. */
  let going: string | null = null;
  function follow(e: MouseEvent, index: number): void {
    const a = (e.composedPath()[0] as Element | undefined)?.closest?.('a, area'); if (!a) return;
    const written = a.getAttribute('href') ?? a.getAttributeNS('http://www.w3.org/1999/xlink', 'href'); if (written === null) return;
    e.preventDefault();
    const href = book.sections[index].resolveHref?.(written) ?? written;
    if (book.isExternal?.(href) ?? /^\w+:/.test(href)) {
      if (controller.onexternallink) controller.onexternallink(written);
      else if (/^(https?|mailto|tel):/i.test(written)) window.open(written, '_blank', 'noopener,noreferrer');
    } else void goTo(href);
  }

  const onPage = (e: Event): void => {
    if (e.target !== el || placing) return;
    kept = going; going = null; tell();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = new ResizeObserver(() => {
    if (!pages[0]?.offsetWidth || !size || sizeNow() === size) return;
    clearTimeout(timer); timer = setTimeout(() => { if (!disposed && pages[0].offsetWidth && sizeNow() !== size) void again(); }, RESIZED);
  });

  const controller: BookController = {
    book, toc: book.toc ?? [], onrelocate: options.onrelocate ?? null, onexternallink: options.onexternallink ?? null,
    get location() { return location(); },
    get complete() { return finished; },
    goTo,
    async setStyles(css) { if (css === styles) return; styles = css; await again(); },
    dispose() {
      if (disposed) return;
      disposed = true; round++; clearTimeout(timer); watch.disconnect(); el.removeEventListener('pagechange', onPage);
      for (const p of pages) p.remove();
      grow(); finish(); sections.close(); fonts.dispose(); if (own) book.destroy?.();
    },
  };

  // One empty page to begin with: <le-pli> gives it the size to lay the book out for.
  const first: Node[] = []; addPage(first); el.insertBefore(first[0], marker());
  await new Promise<void>(done => { if (pages[0].offsetWidth) { done(); return; } const o = new ResizeObserver(() => { if (pages[0].offsetWidth) { o.disconnect(); done(); } }); o.observe(pages[0]); });
  el.addEventListener('pagechange', onPage);
  await layOut(() => options.start ?? null);
  watch.observe(pages[0]);
  return controller;
}

function fragment(nodes: readonly Node[]): DocumentFragment { const f = document.createDocumentFragment(); f.append(...nodes); return f; }
