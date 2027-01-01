// <le-pli>: a book of <le-pli-page> children that turn like paper. All the book's logic is in the core (`le-pli`):
// this element only builds its shadow root, reads its attributes and properties, follows its size and children,
// and turns the book's notifications into DOM events. It never writes to its children or to its own attributes.
// (boot-fn.ts lays the book out before this file has loaded: what is changed here in where things lie is to be changed there.)
import { BOARD, GUTTER_TINT, GUTTER_WIDTH, OPENING, SHOW_THROUGH, canCaptureInCanvas, createBook, createView, layoutBook, parseRoom, shown, spreadOf, type Book, type Display, type Hand, type Inset, type Interaction, type JumpOptions, type Look, type Section, type View } from '../core';
import { Base, upgradeProperties } from './base';
import { addStyles, makeCover, type Cover, type Dress } from './dress';
import type { LePliPageElement } from './le-pli-page';

const STYLE = `
:host { display: block; position: relative; overflow: hidden; touch-action: none;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none }
:host([hidden]) { display: none }
canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block }
.pages { position: absolute; left: 0; top: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none }
/* The real pages are shown at rest, above the canvas (it shows them only while a leaf turns): text is selected and links
   are followed as anywhere. With HTML-in-Canvas only the open ones are there, the others wait inside the canvas. */
.pages.rest { opacity: 1; pointer-events: auto; z-index: 1 }
/* Where a page lies is the book's: !important, which in a shadow root wins over the page's own styles (a page
   styled position: relative would otherwise stack in flow, and its text would not be where it is drawn).
   How the page lays out its content (display) is its own. Only a plain block becomes flow-root: inside a canvas the
   page is not positioned, and the first paragraph's margin would push its paper down. */
::slotted(le-pli-page) { display: flow-root; position: absolute !important; left: 0 !important; top: 0 !important;
  box-sizing: border-box; overflow: hidden;
  width: calc(var(--le-pli-page-width, 0px) - var(--le-pli-inset, 0px)); height: calc(var(--le-pli-page-height, 0px) - 2 * var(--le-pli-inset, 0px)) }
/* A cover's boards, outside and inside, reach past the leaves. */
::slotted(le-pli-page[cover]), ::slotted(le-pli-page[pasted]) { width: var(--le-pli-page-width, 0px); height: var(--le-pli-page-height, 0px) }
::slotted(le-pli-page:state(block)) { display: flow-root !important }
/* The open pages lie where they are drawn: the text under a finger is the text drawn there. Which they are the slots say,
   not the pages' states: Safari does not follow a state that changes on a slotted element. */
.left::slotted(le-pli-page) { transform: translate(calc(var(--le-pli-left-x, 0px) + var(--le-pli-inset, 0px)), calc(var(--le-pli-top, 0px) + var(--le-pli-inset, 0px))) !important }
.right::slotted(le-pli-page) { transform: translate(var(--le-pli-right-x, 0px), calc(var(--le-pli-top, 0px) + var(--le-pli-inset, 0px))) !important }
.left::slotted(le-pli-page[cover]), .left::slotted(le-pli-page[pasted]) { transform: translate(var(--le-pli-left-x, 0px), var(--le-pli-top, 0px)) !important }
.right::slotted(le-pli-page[cover]), .right::slotted(le-pli-page[pasted]) { transform: translate(var(--le-pli-right-x, 0px), var(--le-pli-top, 0px)) !important }
/* The shade by the spine, over the open pages, as the canvas draws it on the others. */
.fold { position: absolute; left: 0; top: calc(var(--le-pli-top, 0px) + var(--le-pli-inset, 0px)); width: var(--le-pli-page-width, 0px); height: calc(var(--le-pli-page-height, 0px) - 2 * var(--le-pli-inset, 0px)); pointer-events: none }
.fold.on-left { transform: translateX(var(--le-pli-left-x, 0px)); background: linear-gradient(to left, FOLD) }
.fold.on-right { transform: translateX(var(--le-pli-right-x, 0px)); background: linear-gradient(to right, FOLD) }
.others::slotted(le-pli-page) { pointer-events: none }
.pages .others::slotted(le-pli-page) { opacity: 0 }
`;
/** Per mode: selecting needs the text selectable (and the long-press menu back). */
const MODE_STYLE: Record<Interaction, string> = {
  turn: '', read: '',
  select: ':host { user-select: text; -webkit-user-select: text; -webkit-touch-callout: default }',
};
const INTERACTIONS: readonly Interaction[] = ['turn', 'read', 'select'];
const PROPS = ['page', 'display', 'paper', 'interaction', 'tapToTurn', 'scrollThrough', 'opening', 'showThrough', 'gutter', 'coverTitle', 'coverAuthor', 'coverColor', 'coverBack', 'endpaper', 'coverInset', 'coverThickness', 'closedPosition', 'pageNumbers', 'perspective', 'aspect', 'room', 'values', 'look', 'backend'] as const;
const DISPLAYS: readonly Display[] = ['single', 'spread'];

/** '3/4', '0.75' → 0.75; anything else → null. */
function ratio(value: string | number | null): number | null {
  if (typeof value === 'number') return value > 0 && Number.isFinite(value) ? value : null;
  if (!value) return null;
  const m = /^\s*(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+)\s*)?$/.exec(value);
  const v = m ? Number(m[1]) / (m[2] ? Number(m[2]) : 1) : NaN;
  return v > 0 && Number.isFinite(v) ? v : null;
}

type Said = Exclude<keyof Cover, 'lining'>;
const COVER: Record<string, Said> = { 'cover-title': 'title', 'cover-author': 'author', 'cover-color': 'color', 'cover-back': 'back', endpaper: 'endpaper' };

/** '2.5%', '12px', 12 → how far; anything else → the default. */
function measure(value: string | number | null, otherwise: number): Inset {
  const m = /^\s*(\d*\.?\d+)\s*(%|px)?\s*$/.exec(String(value ?? ''));
  return !m ? { share: otherwise } : m[2] === '%' ? { share: Number(m[1]) / 100 } : { px: Number(m[1]) };
}

/** A shade: a number 0..1, 'none' → 0; anything else → null (by the paper). */
function strength(value: number | string | null): number | null {
  if (value === 'none') return 0;
  const v = value === null || value === '' ? NaN : Number(value);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null;
}

// A property set to null or undefined is its default again, as an attribute taken away is: a framework that sets properties
// (React 19 does, for those an element has) says so that a value is no longer given.
export class LePliElement extends Base {
  static observedAttributes = ['page', 'display', 'paper', 'interaction', 'tap-to-turn', 'scroll-through', 'opening', 'show-through', 'gutter', 'cover-title', 'cover-author', 'cover-color', 'cover-back', 'endpaper', 'cover-inset', 'cover-thickness', 'closed-position', 'page-numbers', 'perspective', 'aspect', 'room'];

  readonly #book: Book;
  #view: View | null = null;
  #root: ShadowRoot | null = null;
  #canvas: HTMLCanvasElement | null = null;
  /** The open pages' slots, above the canvas, and the slot of all the others (with HTML-in-Canvas it is inside the canvas). */
  #left: HTMLSlotElement | null = null;
  #right: HTMLSlotElement | null = null;
  #others: HTMLSlotElement | null = null;
  #inCanvas = false;
  #sizes: HTMLStyleElement | null = null;
  #pages: LePliPageElement[] = [];
  #papersSeen: (string | undefined)[] = [];
  #pastedSeen: boolean[] = [];
  #collected = false;
  #wantPage: number | null = null;
  #resize: ResizeObserver | null = null;
  #papers: MutationObserver | null = null;
  #children: MutationObserver | null = null;
  #perspective = 0.4;
  #look: Partial<Look> = {};
  #aspect = 0.75;
  #room: string | number | null = null;
  #interaction: Interaction = 'turn';
  #showThrough = SHOW_THROUGH;
  #gutter: number | null = null;
  #cover: Cover = { title: null, author: null, color: null, back: null, endpaper: null };
  #coverInset: string | number | null = null;
  #coverThickness: string | number | null = null;
  #closedPosition: 'center' | 'side' = 'center';
  /** Where the pages lie, as laid out, and how far a closed book has moved from there to the middle, CSS px. */
  #place = { css: '', left: 0, right: 0 };
  #shift = 0;
  /** Whether the book has a cover at either end, with its endpapers: then the boards are larger than the pages. */
  #bound = false;
  #dress: Dress | null = null;
  /** Whether the covers are made here, not the author's. */
  #made = false;
  /** The covers' colours at their edges, front and back, as they came out in their pictures. */
  #lining: [string | null, string | null] = [null, null];
  #numbers: number | null = null;
  #folds: Record<'left' | 'right', HTMLElement | null> = { left: null, right: null };
  #backend: 'auto' | 'foreign-object' = 'auto';
  #mode: HTMLStyleElement | null = null;
  #layer: HTMLElement | null = null;
  /** The height this element gave itself because its CSS gave it none; null while CSS decides. */
  #ownHeight: number | null = null;

  constructor() {
    super();
    this.#book = createBook({ papers: [] });
    this.#book.onpagechange = d => { this.#placePages(); this.#dropHiddenSelection(); this.#view?.draw(); this.#emit('pagechange', d); };
    this.#book.onturnstart = d => { this.#layer?.classList.remove('rest'); this.#emit('turnstart', d); };
    this.#book.onturnend = d => { this.#view?.draw(); if (!this.#inCanvas) this.#layer?.classList.add('rest'); this.#emit('turnend', d); };
    upgradeProperties(this, PROPS);
  }

  // ---- the API ----
  /** The current page, 0-based. In a spread, the spread containing it is shown. Setting it jumps there. */
  get page(): number { return this.#wantPage ?? this.#book.page; }
  set page(value: number) {
    if (value === null || value === undefined) return; // (no page said: the book stays where it is)
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    // Before the pages are known (set before the upgrade, or in the HTML) the page would be clamped to nothing: keep it.
    if (this.#collected) this.#book.setPage(v); else this.#wantPage = v;
  }
  /** 'spread' (default) or 'single'. */
  get display(): Display { return this.#book.display; }
  set display(value: Display) { value ??= 'spread'; if (DISPLAYS.includes(value)) { this.#book.setDisplay(value); this.#number(); this.#layout(); } }
  /** The paper of pages that name none: newspaper, book (default), magazine, card or hard. */
  get paper(): string { return this.#book.paper; }
  set paper(value: string) { value ??= 'book'; if (value) { this.#book.setPaper(String(value)); this.#shade(); } }
  /** What a touch does: 'turn' (default, any touch can turn), 'read' (a finger along the text does not turn),
   *  'select' (touches on text select it; turning from blank space and from beside the pages).
   *  With `tapToTurn`, a tap on blank space turns the page, in every mode. */
  get interaction(): Interaction { return this.#interaction; }
  set interaction(value: Interaction) {
    value ??= 'turn';
    if (!INTERACTIONS.includes(value) || value === this.#interaction) return;
    const leaving = this.#interaction;
    // What the finger was doing ends with the mode: a turn goes back, a finger is let go.
    this.#book.cancel(); this.#view?.release();
    this.#interaction = value; this.#book.setInteraction(value);
    this.#styleTouch();
    // Text that can no longer be selected keeps no selection (a browser may keep it, unreachable).
    if (leaving === 'select') { const sel = this.ownerDocument.getSelection(); if (sel?.anchorNode && this.contains(sel.anchorNode)) sel.removeAllRanges(); }
  }
  /** Whether a tap on blank space turns the page (right page forward, left back). Off by default. */
  get tapToTurn(): boolean { return this.#book.tapToTurn; }
  set tapToTurn(value: boolean) { this.#book.setTapToTurn(!!value); }
  /**
   * Whether a finger that goes up or down over the book scrolls the page the book is on (off by default: any finger turns).
   * On touch screens a finger then turns only when it goes across. For a book that fills most of a phone's screen.
   */
  get scrollThrough(): boolean { return this.#book.scrollThrough; }
  set scrollThrough(value: boolean) { this.#book.setScrollThrough(!!value); this.#styleTouch(); }
  /** Single page: the angle the half of the book that is not shown stands at to the page, degrees, 90 to 180 (flat); default 100.
   *  Raised, the page turned last stays standing on it. */
  get opening(): number { return this.#book.opening; }
  set opening(value: number) { this.#book.setOpening(Number(value ?? OPENING)); if (!this.#book.turning) this.#view?.draw(); }
  /** How much of what is printed on a page shows through its blank back (single page), 0 (opaque) to 1. */
  get showThrough(): number { return this.#showThrough; }
  set showThrough(value: number) {
    const v = Number(value ?? SHOW_THROUGH); if (!Number.isFinite(v)) return;
    this.#showThrough = Math.max(0, Math.min(1, v));
    if (this.#view) { this.#view.showThrough = this.#showThrough; if (!this.#book.turning) this.#view.draw(); }
  }
  /**
   * The shade of the pages toward the spine, 0 (none) to 1; null (default): by the paper, darkest for `book`, none on
   * covers. As an attribute also `none`. The same from CSS: `--le-pli-gutter`.
   */
  get gutter(): number | null { return this.#gutter; }
  set gutter(value: number | string | null) { this.#gutter = strength(value); this.#shade(); }
  /**
   * A ready-made hard cover, once any of the first four is given: the title and the author on the front, the text on the
   * back, and the colour of the boards (the ink and the frame go with it). It adds a cover and an endpaper at either end
   * of the book, and a blank page where the pages come out odd: they count as pages (`page`, `pageCount`).
   */
  get coverTitle(): string | null { return this.#cover.title; }
  set coverTitle(value: string | null) { this.#setCover('title', value); }
  get coverAuthor(): string | null { return this.#cover.author; }
  set coverAuthor(value: string | null) { this.#setCover('author', value); }
  get coverColor(): string | null { return this.#cover.color; }
  set coverColor(value: string | null) { this.#setCover('color', value); }
  get coverBack(): string | null { return this.#cover.back; }
  set coverBack(value: string | null) { this.#setCover('back', value); }
  /** The paper inside that cover: a colour, or a class of yours with any background. Default: a paper of the cover's tone. */
  get endpaper(): string | null { return this.#cover.endpaper; }
  set endpaper(value: string | null) { this.#setCover('endpaper', value); }
  /**
   * How far a cover reaches past the pages at the top, the bottom and the free edge: px, or a share of the page's width
   * ('3%'); `0` for as large as the pages. Default 2.5%. For a cover made here, and for pages marked `cover` at either end.
   */
  get coverInset(): string | number | null { return this.#coverInset; }
  set coverInset(value: string | number | null) { this.#coverInset = value; this.#layout(); }
  /** How thick a cover's boards are as they turn: px, or a share of the page's width. Default 0.9%, `0` for as thin as paper. */
  get coverThickness(): string | number | null { return this.#coverThickness; }
  set coverThickness(value: string | number | null) { this.#coverThickness = value; this.#thicken(); }
  /**
   * Where a closed book lies in a spread: `center` (default), moving aside as the cover opens, or `side`: right of the
   * spine closed at the front, left of it closed at the back, where its pages are when it is open.
   */
  get closedPosition(): 'center' | 'side' { return this.#closedPosition; }
  set closedPosition(value: 'center' | 'side') {
    this.#closedPosition = value === 'side' ? 'side' : 'center';
    if (this.#view) { this.#view.centred = this.#closedPosition === 'center'; if (!this.#book.turning) this.#view.draw(); }
  }
  /**
   * Page numbers at the foot, by the outer edge: true from 1, a number from that one. Covers and endpapers have none and are
   * not counted. Their look: `--le-pli-number-color`, `-font`, `-align`, `-bottom`, or rules for `le-pli-page::after`.
   */
  get pageNumbers(): boolean | number { return this.#numbers ?? false; }
  set pageNumbers(value: boolean | number) {
    const from = value === true ? 1 : value === false || value === null || value === undefined ? null : Math.round(Number(value));
    this.#numbers = from === null || Number.isFinite(from) ? from : 1; this.#number();
  }
  /** Unstable, for tests and the stand: 'foreign-object' forces the fallback capture (read when first connected). */
  get backend(): 'auto' | 'foreign-object' { return this.#backend; }
  set backend(value: 'auto' | 'foreign-object') { if (value === 'auto' || value === 'foreign-object') this.#backend = value; }
  /** 0 (flat) … 1. Default 0.4. */
  get perspective(): number { return this.#perspective; }
  set perspective(value: number) {
    const v = Number(value ?? 0.4);
    if (!Number.isFinite(v)) return;
    this.#perspective = Math.max(0, Math.min(1, v));
    if (this.#view) { this.#view.perspective = this.#perspective; if (!this.#book.turning) this.#view.draw(); }
  }
  /** Width / height of one page: a number or '3/4'. Default 0.75. */
  get aspect(): number { return this.#aspect; }
  set aspect(value: number | string) { const v = ratio(value ?? 0.75); if (v !== null) { this.#aspect = v; this.#layout(); } }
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
  /**
   * Turns to the next page (spread) as a hand would; false when there is none or a finger holds one. `hand`: where it takes
   * the page (`finger`), how far down it goes on the way (`drift`), how fast (`speed`), a stop halfway (`pause`, ms).
   */
  next(hand?: Hand): boolean { return this.#view?.flip('forward', hand) ?? false; }
  /** Turns back a page (spread) as a hand would; false when there is none or a page is turning. */
  prev(hand?: Hand): boolean { return this.#view?.flip('backward', hand) ?? false; }
  /**
   * Leafs through to a page (0-based), however far, in about a second. `finger`: where the thumb holds the paper back, in
   * fractions of the page (x from the spine, y from the top); left out, somewhere on its lower part, never the same twice.
   * `bend`: how much the leaves curl, 0 to 1.2 (default 0.6, with one page shown 0.4). While a page or another jump is in
   * the air it waits for that. False when the book is there already or a finger holds a page. `page = n` jumps with no
   * animation.
   */
  goToPage(page: number, options: JumpOptions = {}): boolean {
    if (this.#collected && this.#view) return this.#view.goToPage(Number(page), options);
    this.page = page; return false;
  }
  get pageCount(): number { return this.#book.pageCount; }
  get turning(): boolean { return this.#book.turning; }
  /** Unstable, for the stand: the turning leaf seen from the page's bottom edge (CSS px), or null. */
  get section(): { section: Section; mirror: boolean; pageWidth: number } | null {
    const section = this.#book.section, sheet = this.#book.frame().sheet;
    return section && sheet ? { section, mirror: sheet.mirror, pageWidth: this.#book.pageSize.width } : null;
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (value === null) {
      if (name === 'room') this.room = null;
      if (name === 'opening') this.opening = OPENING;
      if (name === 'show-through') this.showThrough = SHOW_THROUGH;
      if (name === 'gutter') this.gutter = null;
      if (name === 'page-numbers') this.pageNumbers = false;
      if (name === 'cover-inset') this.coverInset = null;
      if (name === 'cover-thickness') this.coverThickness = null;
      if (name === 'closed-position') this.closedPosition = 'center';
      if (name in COVER) this.#setCover(COVER[name], null);
      if (name === 'scroll-through') this.scrollThrough = false;
      if (name === 'tap-to-turn') this.tapToTurn = false; // a boolean attribute: gone is off
      // An attribute taken away is the default again: a framework that no longer says `display` means a spread.
      if (name === 'display') this.display = 'spread';
      if (name === 'paper') this.paper = 'book';
      if (name === 'interaction') this.interaction = 'turn';
      if (name === 'perspective') this.perspective = 0.4;
      if (name === 'aspect') this.aspect = 0.75;
      return; // (not `page`: the book stays open where it is)
    }
    switch (name) {
      case 'page': this.page = Number(value); break;
      case 'display': this.display = value as Display; break;
      case 'paper': this.paper = value; break;
      case 'interaction': this.interaction = value as Interaction; break;
      case 'show-through': this.showThrough = Number(value); break;
      case 'gutter': this.gutter = value; break;
      case 'cover-inset': this.coverInset = value; break;
      case 'cover-thickness': this.coverThickness = value; break;
      case 'closed-position': this.closedPosition = value as 'center' | 'side'; break;
      case 'page-numbers': this.pageNumbers = value.trim() === '' || !Number.isFinite(Number(value)) ? true : Number(value); break;
      default: if (name in COVER) this.#setCover(COVER[name], value);
      case 'opening': this.opening = Number(value); break;
      case 'tap-to-turn': this.tapToTurn = true; break;
      case 'scroll-through': this.scrollThrough = true; break;
      case 'perspective': this.perspective = Number(value); break;
      case 'aspect': this.aspect = value; break;
      case 'room': this.room = value; break;
    }
  }

  // ---- lifecycle ----
  connectedCallback(): void {
    if (!this.#root) this.#build();
    const canvas = this.#canvas!;
    this.#view = createView({ canvas, book: this.#book, backend: this.#backend });
    this.#view.perspective = this.#perspective;
    this.#view.look = this.#look;
    this.#view.centred = this.#closedPosition === 'center'; this.#shift = 0;
    this.#view.onshift = x => { this.#shift = x; this.#size(); };
    this.#view.showThrough = this.#showThrough;
    if (this.#inCanvas) this.#view.onrest = (pages, shown) => { this.#assign(pages); this.#layer!.classList.toggle('rest', shown); };
    this.#view.onpicture = i => { if (i === 0 || i === this.#pages.length - 1) this.#match(); };
    this.#view.attach(this);
    this.#resize = new ResizeObserver(() => this.#layout());
    this.#resize.observe(this);
    this.#children = new MutationObserver(() => this.#collect());
    this.#children.observe(this, { childList: true });
    this.#papers = new MutationObserver(() => this.#collect());
    this.#papers.observe(this, { subtree: true, attributes: true, attributeFilter: ['paper', 'pasted', 'cover'] });
    this.#collect(true);
    this.#layout();
  }

  disconnectedCallback(): void {
    this.#book.cancel();
    this.#resize?.disconnect(); this.#resize = null;
    this.#papers?.disconnect(); this.#papers = null;
    this.#children?.disconnect(); this.#children = null;
    this.#view?.dispose(); this.#view = null;
  }

  // ---- inside ----
  /** What the browser itself does with a finger: by the mode, and whether it may scroll the page with it. */
  #styleTouch(): void {
    if (this.#mode) this.#mode.textContent = MODE_STYLE[this.#interaction] + (this.#book.scrollThrough ? ':host { touch-action: pan-y }' : '');
  }
  #build(): void {
    const root = this.#root = this.attachShadow({ mode: 'open', slotAssignment: 'manual' });
    const style = document.createElement('style'); style.textContent = STYLE.replaceAll('FOLD', `rgb(${GUTTER_TINT.join(' ')} / var(--fold, 0)), rgb(${GUTTER_TINT.join(' ')} / 0) ${GUTTER_WIDTH * 100}%`);
    this.#sizes = document.createElement('style');
    this.#mode = document.createElement('style'); this.#styleTouch();
    const canvas = this.#canvas = document.createElement('canvas');
    const slot = (name: string): HTMLSlotElement => { const s = document.createElement('slot'); s.className = name; return s; };
    const others = this.#others = slot('others'), left = this.#left = slot('left'), right = this.#right = slot('right');
    // Where the pages are captured from is decided once: inside the canvas where the browser paints them there
    // itself, otherwise in a layer of their own, shown at rest and hidden while a leaf turns (canvas children would
    // have no layout). Which page is in which slot is said by hand (#assign): the children themselves are never touched.
    this.#inCanvas = this.#backend !== 'foreign-object' && canCaptureInCanvas(canvas);
    const pages = this.#layer = document.createElement('div'); pages.className = 'pages';
    if (this.#inCanvas) canvas.append(others); else { pages.append(others); pages.classList.add('rest'); }
    pages.append(left, right);
    for (const side of ['left', 'right'] as const) { const f = this.#folds[side] = document.createElement('div'); f.className = `fold on-${side}`; pages.append(f); }
    root.append(style, this.#sizes, this.#mode, pages, canvas);
  }

  /** Puts the pages into their slots: those of `shown` that lie open into the left and the right one, the rest into the third. */
  #assign(shownPages: readonly HTMLElement[]): void {
    const { left, right } = shown(spreadOf(this.#book.page, this.#book.display), this.#pages.length, this.#book.display);
    const at = (i: number | null): LePliPageElement[] => (i !== null && shownPages.includes(this.#pages[i]) ? [this.#pages[i]] : []);
    const l = at(left), r = at(right), put = (slot: HTMLSlotElement, pages: LePliPageElement[]): void => {
      const now = slot.assignedElements(); if (pages.length !== now.length || pages.some((p, i) => p !== now[i])) slot.assign(...pages);
    };
    put(this.#left!, l); put(this.#right!, r); put(this.#others!, this.#pages.filter(p => p !== l[0] && p !== r[0]));
  }

  #thicken(): void {
    const view = this.#view, width = this.#book.pageSize.width; if (!view || !width) return;
    const { px = 0, share = 0 } = measure(this.#coverThickness, BOARD); view.thickness = share + px / width;
    if (!this.#book.turning) view.draw();
  }
  /** The shade by the spine: the view draws it on the pages it draws, this one on those the browser shows. */
  #shade(): void {
    const view = this.#view; if (!view) return;
    view.gutter = this.#gutter ?? strength(getComputedStyle(this).getPropertyValue('--le-pli-gutter').trim());
    const { left, right } = shown(spreadOf(this.#book.page, this.#book.display), this.#pages.length, this.#book.display);
    for (const [side, i] of [['left', left], ['right', right]] as const) this.#folds[side]?.style.setProperty('--fold', String(i === null ? 0 : view.gutterOf(i)));
    if (!this.#book.turning) view.draw();
  }

  #setCover(what: Said, value: string | null): void {
    const v = value === null || value === undefined ? null : String(value);
    if (this.#cover[what] === v) return;
    this.#cover[what] = v;
    if (this.#root && this.isConnected) this.#collect();
  }
  /** Makes the cover's pages, brings them up to date, or takes them away. */
  #bind(): void {
    // The author's own covers come first: ours are made only where there are none, and theirs get endpapers if they have none.
    const c = this.#cover, own = [...this.children].filter(e => e.localName === 'le-pli-page' && !e.classList.contains('le-pli-endpaper') && !e.classList.contains('le-pli-blank') && !e.classList.contains('le-pli-cover'));
    const first = own[0], last = own[own.length - 1], covers = own.length > 2 && first.hasAttribute('cover') && last.hasAttribute('cover');
    const wanted = !covers && [c.title, c.author, c.color, c.back].some(v => v !== null);
    this.#made = wanted;
    if (covers && !own[1].hasAttribute('pasted') && !own[own.length - 2].hasAttribute('pasted')) {
      addStyles(this); this.#dress ??= makeCover(this.ownerDocument);
      const of = (p: Element): string | null => { const color = getComputedStyle(p).backgroundColor; return /^rgba\(.*, 0\)$|^transparent$/.test(color) ? null : color; };
      this.#dress.update({ ...c, lining: c.color ? undefined : [of(first) ?? this.#lining[0], of(last) ?? this.#lining[1]] });
      return;
    }
    if (!wanted) { if (this.#dress) for (const p of [...this.#dress.front, this.#dress.blank, ...this.#dress.back]) p.remove(); this.#dress = null; return; }
    addStyles(this);
    this.#dress ??= makeCover(this.ownerDocument);
    this.#dress.update(c.color ? c : { ...c, lining: this.#lining });
  }
  /** With no colour given, the boards are lined in what the covers show at their edges: a picture's, if they are pictures. */
  #match(): void {
    const view = this.#view; if (!view || !this.#dress || this.#cover.color) return;
    const at = (i: number): string | null => { const c = view.edgeColor(i); return c && `rgb(${c.join(' ')})`; }, now: [string | null, string | null] = [at(0), at(this.#pages.length - 1)];
    if (now[0] === this.#lining[0] && now[1] === this.#lining[1]) return;
    this.#lining = [now[0] ?? this.#lining[0], now[1] ?? this.#lining[1]]; this.#bind();
  }
  /** The pages in their order: the author's own, between the covers if there are any. */
  #order(): LePliPageElement[] {
    const children = [...this.children].filter((e): e is LePliPageElement => e.localName === 'le-pli-page'), d = this.#dress;
    if (!d) return children;
    const made = new Set<Element>([...d.front, d.blank, ...d.back]), own = children.filter(p => !made.has(p));
    // The back endpaper is the front of its leaf: with an odd page before it, a blank one is bound in.
    const odd = own.length % 2 === 1; if (!odd) d.blank.remove();
    // (Where they stand among the children is for whoever reads the document in order; what counts is this list.)
    if (!this.#made) {
      // The author's covers: only the endpapers are ours.
      for (const p of [...d.front, ...d.back]) if (p.hasAttribute('cover')) p.remove();
      const [front, ...rest] = own, last = rest.pop()!, inside = d.front[1], end = d.back[0];
      if (inside.parentNode !== this) front.after(inside);
      const tail = odd ? [d.blank, end] : [end]; if (tail.some(p => p.parentNode !== this)) last.before(...tail);
      return [front, inside, ...rest, ...tail, last];
    }
    const back = odd ? [d.blank, ...d.back] : d.back;
    if (d.front.some(p => p.parentNode !== this)) this.prepend(...d.front);
    if (back.some(p => p.parentNode !== this)) this.append(...back);
    return [...d.front, ...own, ...back];
  }
  /** Gives the pages their numbers: custom properties, which the rule for `::after` shows (see dress.ts). */
  #number(): void {
    const from = this.#numbers; if (from !== null && this.isConnected) addStyles(this);
    let n = from ?? 0;
    this.#pages.forEach((p, i) => {
      const counts = from !== null && this.#papersSeen[i] !== 'hard' && !this.#pastedSeen[i], text = counts ? `"${n++}"` : '';
      const side = this.#book.display === 'spread' && i % 2 ? 'left' : 'right';
      const set = (name: string, value: string): void => { if (p.style.getPropertyValue(name) !== value) { if (value) p.style.setProperty(name, value); else p.style.removeProperty(name); } };
      set('--le-pli-number', text); set('--le-pli-number-side', counts ? side : '');
      if (!counts && p.getAttribute('style') === '') p.removeAttribute('style');
    });
  }

  /** Reads the pages from the children; tells the book only when they or their papers changed. */
  #collect(force = false): void {
    this.#bind();
    const pages = this.#order();
    const papers = pages.map(p => p.getAttribute('paper') ?? (p.hasAttribute('cover') ? 'hard' : undefined));
    const pasted = pages.map(p => p.hasAttribute('pasted'));
    const same = !force && pages.length === this.#pages.length && pages.every((p, i) => p === this.#pages[i] && papers[i] === this.#papersSeen[i] && pasted[i] === this.#pastedSeen[i]);
    if (same) return; // a turn in progress is cancelled only by a real change
    for (const p of this.#pages) if (!pages.includes(p)) p._place?.(null);
    this.#pages = pages; this.#papersSeen = papers; this.#pastedSeen = pasted;
    for (const p of pages) p._fit?.();
    this.#book.setPages(papers, pasted);
    this.#collected = pages.length > 0; // until there are pages, a page asked for is kept
    if (this.#collected && this.#wantPage !== null) { const want = this.#wantPage; this.#wantPage = null; this.#book.setPage(want); }
    const n = pages.length, bound = n > 4 && pages[0].hasAttribute('cover') && pages[n - 1].hasAttribute('cover') && pages[1].hasAttribute('pasted') && pages[n - 2].hasAttribute('pasted');
    this.#number();
    this.#assign(this.#inCanvas ? [] : pages);
    this.#view?.setPages(pages);
    if (bound !== this.#bound) { this.#bound = bound; this.#layout(); } else this.#placePages();
  }

  #layout(): void {
    const view = this.#view;
    if (!view) return;
    // Layout sizes, not getBoundingClientRect(): an ancestor's transform must not shrink the pages.
    const rect = { width: this.offsetWidth, height: this.offsetHeight };
    // No height from CSS: the element sized itself last time (or is 0 high); let the width decide.
    const auto = this.#ownHeight !== null ? Math.abs(rect.height - this.#ownHeight) < 0.5 : rect.height === 0 && rect.width > 0;
    const roomValue = this.#room ?? (getComputedStyle(this).getPropertyValue('--le-pli-room').trim() || 0);
    const l = layoutBook({ width: rect.width, height: auto ? null : rect.height }, { display: this.#book.display, aspect: this.#aspect, room: parseRoom(roomValue), inset: this.#bound ? measure(this.#coverInset, 0.025) : null });
    this.#ownHeight = auto ? l.height : null;
    const left = this.#book.display === 'spread' ? l.spine.x - l.page.width : l.spine.x;
    this.#place = { left, right: l.spine.x, css: `--le-pli-page-width: ${l.page.width}px; --le-pli-page-height: ${l.page.height}px; --le-pli-inset: ${l.inset}px; --le-pli-top: ${l.spine.y}px${auto ? `; height: ${l.height}px` : ''}` };
    this.#size();
    this.#book.setPageSize(l.page);
    this.#thicken();
    view.resize({ width: rect.width, height: l.height, dpr: devicePixelRatio, spine: l.spine, page: l.page, inset: l.inset });
    this.#placePages();
  }

  #size(): void {
    const { css, left, right } = this.#place;
    if (css) this.#sizes!.textContent = `:host { ${css}; --le-pli-left-x: ${left + this.#shift}px; --le-pli-right-x: ${right + this.#shift}px }`;
  }

  /** A selection in a page that is no longer open would be drawn nowhere and copied by surprise: let it go. */
  #dropHiddenSelection(): void {
    const sel = this.ownerDocument.getSelection(), node = sel?.anchorNode;
    if (!sel || !node || !this.contains(node)) return;
    const pg = (node instanceof Element ? node : node.parentElement)?.closest('le-pli-page');
    const { left, right } = shown(spreadOf(this.#book.page, this.#book.display), this.#pages.length, this.#book.display);
    const at = pg ? this.#pages.indexOf(pg as LePliPageElement) : -1;
    if (at !== left && at !== right) sel.removeAllRanges();
  }

  #placePages(): void {
    const { left, right } = shown(spreadOf(this.#book.page, this.#book.display), this.#pages.length, this.#book.display);
    for (const [i, p] of this.#pages.entries()) p._place?.(i === left ? 'left' : i === right ? 'right' : null);
    if (!this.#inCanvas && this.#root) this.#assign(this.#pages);
    this.#shade();
  }

  #emit(type: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(type, { detail: { ...detail }, bubbles: true, composed: true }));
  }
}
