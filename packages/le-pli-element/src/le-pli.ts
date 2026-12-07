// <le-pli>: a book of <le-pli-page> children that turn like paper. All the book's logic is in the core (`le-pli`):
// this element only builds its shadow root, reads its attributes and properties, follows its size and children,
// and turns the book's notifications into DOM events. It never writes to its children or to its own attributes.
import { canCaptureInCanvas, createBook, createView, layoutBook, parseRoom, shown, spreadOf, type Book, type Display, type Look, type View } from 'le-pli';
import { Base, upgradeProperties } from './base';
import type { LePliPageElement } from './le-pli-page';

const STYLE = `
:host { display: block; position: relative; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none }
:host([hidden]) { display: none }
canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block }
.pages { position: absolute; left: 0; top: 0; opacity: 0; pointer-events: none }
::slotted(le-pli-page) { display: block; position: absolute; left: 0; top: 0; box-sizing: border-box; overflow: hidden;
  width: var(--le-pli-page-width, 0px); height: var(--le-pli-page-height, 0px) }
`;
const PROPS = ['page', 'display', 'paper', 'interaction', 'perspective', 'aspect', 'room', 'values', 'look'] as const;
const DISPLAYS: readonly Display[] = ['single', 'spread'];

/** '3/4', '0.75' → 0.75; anything else → null. */
function ratio(value: string | number | null): number | null {
  if (typeof value === 'number') return value > 0 && Number.isFinite(value) ? value : null;
  if (!value) return null;
  const m = /^\s*(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+)\s*)?$/.exec(value);
  const v = m ? Number(m[1]) / (m[2] ? Number(m[2]) : 1) : NaN;
  return v > 0 && Number.isFinite(v) ? v : null;
}

export class LePliElement extends Base {
  static observedAttributes = ['page', 'display', 'paper', 'interaction', 'perspective', 'aspect', 'room'];

  readonly #book: Book;
  #view: View | null = null;
  #root: ShadowRoot | null = null;
  #canvas: HTMLCanvasElement | null = null;
  #slot: HTMLSlotElement | null = null;
  #sizes: HTMLStyleElement | null = null;
  #pages: LePliPageElement[] = [];
  #papersSeen: (string | undefined)[] = [];
  #collected = false;
  #wantPage: number | null = null;
  #resize: ResizeObserver | null = null;
  #papers: MutationObserver | null = null;
  #perspective = 0.4;
  #look: Partial<Look> = {};
  #aspect = 0.75;
  #room: string | number | null = null;
  #interaction = 'turn';
  /** The height this element gave itself because its CSS gave it none; null while CSS decides. */
  #ownHeight: number | null = null;

  constructor() {
    super();
    this.#book = createBook({ papers: [] });
    this.#book.onpagechange = d => { this.#placePages(); this.#view?.draw(); this.#emit('pagechange', d); };
    this.#book.onturnstart = d => this.#emit('turnstart', d);
    this.#book.onturnend = d => { this.#view?.draw(); this.#emit('turnend', d); };
    upgradeProperties(this, PROPS);
  }

  // ---- the API ----
  /** The current page, 0-based. In a spread, the spread containing it is shown. Setting it jumps there. */
  get page(): number { return this.#wantPage ?? this.#book.page; }
  set page(value: number) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    // Before the pages are known (set before the upgrade, or in the HTML) the page would be clamped to nothing: keep it.
    if (this.#collected) this.#book.setPage(v); else this.#wantPage = v;
  }
  /** 'spread' (default) or 'single'. */
  get display(): Display { return this.#book.display; }
  set display(value: Display) { if (DISPLAYS.includes(value)) { this.#book.setDisplay(value); this.#layout(); } }
  /** The paper of pages that name none: newspaper, book (default), magazine, card or hard. */
  get paper(): string { return this.#book.paper; }
  set paper(value: string) { if (value) this.#book.setPaper(String(value)); }
  /** 'turn' only for now ('select' and 'read' are coming). */
  get interaction(): string { return this.#interaction; }
  set interaction(value: string) { if (value === 'turn') this.#interaction = value; }
  /** 0 (flat) … 1. Default 0.4. */
  get perspective(): number { return this.#perspective; }
  set perspective(value: number) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    this.#perspective = Math.max(0, Math.min(1, v));
    if (this.#view) { this.#view.perspective = this.#perspective; if (!this.#book.turning) this.#view.draw(); }
  }
  /** Width / height of one page: a number or '3/4'. Default 0.75. */
  get aspect(): number { return this.#aspect; }
  set aspect(value: number | string) { const v = ratio(value); if (v !== null) { this.#aspect = v; this.#layout(); } }
  /** Space kept around the pages for the lifted sheet: px, or up to four values like CSS padding. Unset: --le-pli-room, else 0. */
  get room(): string | number | null { return this.#room; }
  set room(value: string | number | null) { this.#room = value; this.#layout(); }
  /** Unstable, for the le-pli stand: model parameters over the paper's own. */
  set values(value: Record<string, number>) { this.#book.setValues(value ?? {}); }
  /** Unstable, for the le-pli stand: light and shadow over the defaults. */
  get look(): Partial<Look> { return { ...this.#look }; }
  set look(value: Partial<Look>) {
    this.#look = { ...(value ?? {}) };
    if (this.#view) { this.#view.look = this.#look; if (!this.#book.turning) this.#view.draw(); }
  }
  get pageCount(): number { return this.#book.pageCount; }
  get turning(): boolean { return this.#book.turning; }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (value === null) {
      if (name === 'room') this.room = null;
      return; // other settings keep their value: removing an attribute does not reset what a property set
    }
    switch (name) {
      case 'page': this.page = Number(value); break;
      case 'display': this.display = value as Display; break;
      case 'paper': this.paper = value; break;
      case 'interaction': this.interaction = value; break;
      case 'perspective': this.perspective = Number(value); break;
      case 'aspect': this.aspect = value; break;
      case 'room': this.room = value; break;
    }
  }

  // ---- lifecycle ----
  connectedCallback(): void {
    if (!this.#root) this.#build();
    const canvas = this.#canvas!;
    this.#view = createView({ canvas, book: this.#book });
    this.#view.perspective = this.#perspective;
    this.#view.look = this.#look;
    this.#view.attach(this);
    this.#resize = new ResizeObserver(() => this.#layout());
    this.#resize.observe(this);
    this.#papers = new MutationObserver(() => this.#collect());
    this.#papers.observe(this, { subtree: true, attributes: true, attributeFilter: ['paper'] });
    this.#collect(true);
    this.#layout();
  }

  disconnectedCallback(): void {
    this.#book.cancel();
    this.#resize?.disconnect(); this.#resize = null;
    this.#papers?.disconnect(); this.#papers = null;
    this.#view?.dispose(); this.#view = null;
  }

  // ---- inside ----
  #build(): void {
    const root = this.#root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style'); style.textContent = STYLE;
    this.#sizes = document.createElement('style');
    const canvas = this.#canvas = document.createElement('canvas');
    const slot = this.#slot = document.createElement('slot');
    // Where the pages are captured from is decided once: inside the canvas where the browser paints them there
    // itself, otherwise in an unseen layer behind it (canvas children would have no layout).
    if (canCaptureInCanvas(canvas)) { canvas.append(slot); root.append(style, this.#sizes, canvas); }
    else { const pages = document.createElement('div'); pages.className = 'pages'; pages.append(slot); root.append(style, this.#sizes, pages, canvas); }
    slot.addEventListener('slotchange', () => this.#collect());
  }

  /** Reads the pages from the slot; tells the book only when they or their papers changed. */
  #collect(force = false): void {
    const pages = (this.#slot?.assignedElements() ?? []).filter((e): e is LePliPageElement => e.localName === 'le-pli-page');
    const papers = pages.map(p => p.getAttribute('paper') ?? undefined);
    const same = !force && pages.length === this.#pages.length && pages.every((p, i) => p === this.#pages[i] && papers[i] === this.#papersSeen[i]);
    if (same) return; // a turn in progress is cancelled only by a real change
    for (const p of this.#pages) if (!pages.includes(p)) p._place?.(null);
    this.#pages = pages; this.#papersSeen = papers;
    this.#book.setPages(papers);
    this.#collected = pages.length > 0; // until there are pages, a page asked for is kept
    if (this.#collected && this.#wantPage !== null) { const want = this.#wantPage; this.#wantPage = null; this.#book.setPage(want); }
    this.#view?.setPages(pages);
    this.#placePages();
  }

  #layout(): void {
    const view = this.#view;
    if (!view) return;
    // Layout sizes, not getBoundingClientRect(): an ancestor's transform must not shrink the pages.
    const rect = { width: this.offsetWidth, height: this.offsetHeight };
    // No height from CSS: the element sized itself last time (or is 0 high); let the width decide.
    const auto = this.#ownHeight !== null ? Math.abs(rect.height - this.#ownHeight) < 0.5 : rect.height === 0 && rect.width > 0;
    const roomValue = this.#room ?? (getComputedStyle(this).getPropertyValue('--le-pli-room').trim() || 0);
    const l = layoutBook({ width: rect.width, height: auto ? null : rect.height }, { display: this.#book.display, aspect: this.#aspect, room: parseRoom(roomValue) });
    this.#ownHeight = auto ? l.height : null;
    this.#sizes!.textContent = `:host { --le-pli-page-width: ${l.page.width}px; --le-pli-page-height: ${l.page.height}px${auto ? `; height: ${l.height}px` : ''} }`;
    this.#book.setPageSize(l.page);
    view.resize({ width: rect.width, height: l.height, dpr: devicePixelRatio, spine: l.spine, page: l.page });
    this.#placePages();
  }

  #placePages(): void {
    const { left, right } = shown(spreadOf(this.#book.page, this.#book.display), this.#pages.length, this.#book.display);
    for (const [i, p] of this.#pages.entries()) p._place?.(i === left ? 'left' : i === right ? 'right' : null);
  }

  #emit(type: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { ...detail }, bubbles: true, composed: true }));
  }
}
