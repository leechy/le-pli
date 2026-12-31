// A book on a canvas: the capturer and the renderer set up on one canvas, page textures followed, a frame drawn
// from the book's state, and the finger turned into the book's touches. Browser only, no framework: every
// component (web component, React, Vue…) calls this and keeps only its own markup and lifecycle.
import { createCapturer } from '../capture';
import { supportsHtmlInCanvas } from '../capture/html-in-canvas';
import type { PageCapture, Size } from '../capture/types';
import { watchElement } from '../capture/watch';
import { offCentre, type Answer, type Book, type Direction, type Frame, type Hand, type JumpOptions, type PointerKind, type Touch } from '../book';
import { underPoint } from './under';
import { LOOK_RAISED, SHOW_THROUGH, createSheetRenderer, type Highlight, type Layer, type Look, type SheetRenderer } from '../render/sheet-renderer';

export interface ViewSize {
  /** The canvas's CSS size and the device pixel ratio. */
  width: number; height: number; dpr: number;
  /** The spine's top end and one page, CSS px from the canvas's top-left corner (see layoutBook). */
  spine: { x: number; y: number }; page: Size;
  /**
   * A cover whose boards reach past the leaves by this much, CSS px (see layoutBook): the first two and the last two pages
   * are the boards, as large as `page`, and seen under the others, which are smaller at the top, the bottom and the free edge.
   */
  inset?: number;
}

export interface View {
  /** The page elements, in page order. Inside the canvas when canCaptureInCanvas() said so, beside it otherwise. */
  setPages(elements: readonly HTMLElement[]): void;
  /** Sets the canvas's pixel size (its CSS size is the caller's) and where the pages lie. */
  resize(size: ViewSize): void;
  draw(): void;
  /** Listens for the finger on `target` (the element the pages and canvas are in). */
  attach(target: HTMLElement): void;
  detach(): void;
  /** Lets go of every finger the view holds or waits on (the book's turn is the caller's to cancel). */
  release(): void;
  /** Turns a leaf with no finger (book.flip) and plays it; false when it cannot. */
  flip(direction: Direction, hand?: Hand): boolean;
  /** Leafs through to a page (book.goToPage) and plays it; false when it cannot. */
  goToPage(page: number, options?: JumpOptions): boolean;
  /** Frees the GPU resources and listeners; safe to call more than once. */
  dispose(): void;
  /** Resolves when the pages around the open one have their first textures (the others are captured when they are needed). */
  readonly ready: Promise<void>;
  /**
   * For a host that can move pages in and out of the canvas (a component with slots): called at rest with the open pages,
   * once their pictures are taken, to be shown as they are over the canvas (`shown`): then text is selected, links are
   * followed and pages scroll as anywhere else, with nothing for the browser to work out about the canvas. When a page
   * turns they are to be hidden (`shown` false); any no longer in the list goes back into the canvas, to be captured there.
   */
  onrest: ((pages: readonly HTMLElement[], shown: boolean) => void) | null;
  /** A closed book in a spread lies in the middle, and moves aside as its cover opens (default); else it stays beside the spine. */
  centred: boolean;
  /** Told at rest when the book has moved that way, CSS px from where `spine` says: for a host that shows the open pages itself. */
  onshift: ((x: number) => void) | null;
  perspective: number;
  /** Shown outside a page's content and mixed into a back that shows the front through. 0..1. */
  paperColor: [number, number, number];
  /** How much of what is printed on a page shows through its blank back, 0..1. */
  showThrough: number;
  /** How thick a cover's board is, as a share of the page's width (default BOARD; 0: as thin as paper). */
  thickness: number;
  /** The shade toward the spine, 0 (none) .. 1; null (default): by each page's paper. */
  gutter: number | null;
  /** Whenever the picture of a page has been taken, the first time or anew. */
  onpicture: ((index: number) => void) | null;
  /** The colour of page `index` along its free edge, 0..255, from its picture; null while there is none (or nothing on it there). */
  edgeColor(index: number): [number, number, number] | null;
  /** What it comes to on page `index`: for a host that shows the open pages itself (see onrest) and shades them alike. */
  gutterOf(index: number): number;
  /** Light and shadow over the defaults (LOOK). */
  look: Partial<Look>;
}

/** A cover's board: some 1.5 mm of a page 16 cm wide. */
export const BOARD = 0.009;
/**
 * How dark a page gets toward the spine, by its paper: thin leaves of a flat pile hardly go down to it, a sewn book's do.
 * Boards do not bend at all.
 */
export const GUTTER: Record<string, number> = { newspaper: 0.07, magazine: 0.1, book: 0.13, card: 0.05, hard: 0 };

/** What changes the look of a page without changing its elements. */
const STIRS = ['input', 'change', 'scroll', 'toggle'] as const;
/** Pages captured at a time: painted by the browser they hold up its frames, drawn through an image they mostly wait. */
const PAINTED_AT_ONCE = 2, DRAWN_AT_ONCE = 10;

/** A flat page raised about the spine by `degrees`, in strips: perspective is worked out at the vertices. */
const STRIPS = 33;
let raisedMesh: { key: string; mesh: { cols: number; rows: number; positions: Float32Array } } | null = null;
function raised(page: Size, degrees: number): { cols: number; rows: number; positions: Float32Array } {
  const key = `${page.width} ${page.height} ${degrees}`;
  if (raisedMesh?.key !== key) {
    const positions = new Float32Array(STRIPS * 2 * 3), a = (degrees * Math.PI) / 180;
    for (let r = 0; r < 2; r++) for (let c = 0; c < STRIPS; c++) { const u = (c * page.width) / (STRIPS - 1); positions.set([u * Math.cos(a), r * page.height, u * Math.sin(a)], (r * STRIPS + c) * 3); }
    raisedMesh = { key, mesh: { cols: STRIPS, rows: 2, positions } };
  }
  return raisedMesh.mesh;
}

/** Whether pages should go inside the canvas: the browser captures them there itself (HTML-in-Canvas). */
export function canCaptureInCanvas(canvas: HTMLCanvasElement): boolean {
  const gl = canvas.getContext('webgl2');
  return !!gl && supportsHtmlInCanvas(gl);
}

export function createView(o: { canvas: HTMLCanvasElement; book: Book; backend?: 'auto' | 'foreign-object' }): View {
  const { canvas, book } = o, backend = o.backend ?? 'auto';
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('le-pli: this browser has no WebGL2');
  let capturer = createCapturer({ canvas, gl, backend });
  let renderer: SheetRenderer = createSheetRenderer(gl);
  let elements: HTMLElement[] = [];
  const captures = new Map<HTMLElement, PageCapture>();
  let size: ViewSize = { width: 0, height: 0, dpr: 1, spine: { x: 0, y: 0 }, page: { width: 0, height: 0 } }, display = book.display;
  /** Whether a page is one of the cover's boards, outside or inside. */
  const board = (i: number): boolean => i < 2 || i >= elements.length - 2, bound = (): boolean => !!size.inset && elements.length > 4;
  let target: HTMLElement | null = null, frame = 0, disposed = false;
  const fingers = new Set<number>();

  // ---- pictures of the pages ----
  // Only of those the book needs (book.needs): a long book would fill the graphics memory, and hold the browser up at the start.
  /** What was asked for last, and the round of captures it began: a newer one takes over from an older. */
  let needed: number[] = [], neededKey = '', round = 0, loading: Promise<void> = Promise.resolve(), busy = false;
  const inCanvas = supportsHtmlInCanvas(gl) && backend !== 'foreign-object';

  function take(index: number): Promise<void> {
    const el = elements[index]; if (!el) return Promise.resolve();
    const fresh = !captures.has(el), c = capturer.add(el, { index, sheet: size.page, ...(bound() && !board(index) ? { fit: 'none' as const, align: { x: book.display === 'spread' && index % 2 ? 'end' as const : 'start' as const, y: 'center' as const } } : {}) });
    captures.set(el, c);
    c.onupdate = () => { view.onpicture?.(index); if (!book.turning) view.draw(); };
    return fresh ? c.ready.then(() => { if (!disposed) view.onpicture?.(index); if (!disposed && !book.turning && open().includes(index)) view.draw(); }) : c.ready;
  }
  /** Sees to it that the pages the book needs now are captured, in its order. */
  function follow(): void {
    if (size.page.width <= 0 || size.page.height <= 0) return; // nothing to capture at: wait for a size
    needed = book.needs(); if (bound()) needed = [...new Set([...needed.slice(0, 2), 1, elements.length - 2, 0, elements.length - 1, ...needed])]; // (the boards are always in sight)
    const key = needed.join();
    if (key !== neededKey) {
      neededKey = key; const mine = ++round, left = needed.filter(i => elements[i] && !captures.get(elements[i])?.texture);
      const worker = async (): Promise<void> => { while (left.length && mine === round && !disposed) await take(left.shift()!); };
      busy = left.length > 0;
      loading = Promise.all(Array.from({ length: inCanvas ? PAINTED_AT_ONCE : DRAWN_AT_ONCE }, worker)).then(() => {
        if (mine !== round || disposed) return;
        busy = false; if (skipped && !book.turning) view.draw();
      });
    }
    if (book.turning) return; // (a page let go of now may still be in the air)
    const keep = new Set(needed.map(i => elements[i]));
    for (const [el, c] of captures) if (!keep.has(el)) { c.release(); captures.delete(el); }
  }
  /** The pages or their size have changed: those captured are registered anew, those gone are dropped. */
  function capture(): void {
    const at = new Map(elements.map((el, i) => [el, i]));
    for (const [el, c] of captures) if (!at.has(el)) { c.release(); captures.delete(el); }
    if (view.onrest) rest([], false); // back into the canvas, all of them, to be taken again
    if (size.page.width > 0 && size.page.height > 0) for (const el of captures.keys()) void take(at.get(el)!);
    if (view.onrest && captures.size) {
      const mine = ++retake; retaking = true;
      void Promise.all([...captures.values()].map(c => c.refresh())).then(() => { if (mine !== retake || disposed) return; retaking = false; if (!book.turning) view.draw(); });
    }
    neededKey = ''; follow();
  }

  // ---- the open pages, shown by the browser itself while the book is at rest (see onrest) ----
  /** Those out of the canvas, and whether each has changed since its picture was taken. */
  const resting = new Map<HTMLElement, { changed: boolean; stop: () => void }>();
  let atRest = false, retake = 0, retaking = false;
  function rest(pages: readonly HTMLElement[], shown: boolean): void {
    const back: HTMLElement[] = [];
    for (const [el, r] of resting) if (!pages.includes(el)) { r.stop(); resting.delete(el); if (r.changed || lively(el)) back.push(el); }
    for (const el of pages) if (!resting.has(el)) {
      const r = { changed: false, stop: () => { stop(); for (const t of STIRS) el.removeEventListener(t, stirred, true); } };
      const stirred = (): void => { r.changed = true; }, stop = watchElement(el, stirred, 0);
      for (const t of STIRS) el.addEventListener(t, stirred, true);
      resting.set(el, r);
    }
    atRest = shown;
    view.onrest?.(pages, shown);
    for (const el of back) void captures.get(el)?.refresh();
  }
  /** Pages that look different from moment to moment: their pictures are taken anew whenever they are turned. */
  const lively = (el: HTMLElement): boolean => !!el.querySelector('video, canvas') || (el.getAnimations?.({ subtree: true }).length ?? 0) > 0;
  function settle(f: ReturnType<Book['frame']>): void {
    if (!view.onrest) return;
    if (book.turning) { if (atRest) rest([...resting].filter(([el, r]) => !r.changed && !lively(el)).map(([el]) => el), false); return; }
    const pages = [f.left, f.under].filter(p => p !== null && !!elements[p]) as number[];
    if (!retaking && pages.every(picture)) rest(pages.map(p => elements[p]), true);
  }

  /** The pages seen at rest. */
  const open = (): number[] => { const f = book.frame(); return [f.left, f.under, f.standing, f.standingBack, ...(bound() ? [1, elements.length - 2] : [])].filter(p => p !== null && p !== undefined); };
  const picture = (page: number): Layer | null => { const el = elements[page], c = el && captures.get(el); return c?.texture ? { texture: c.texture, rect: c.rect } : null; };
  /**
   * A page's picture. One that is not there yet goes by in the air as the nearest that is (of the same side of its leaf):
   * nobody can read it, and an empty one would show.
   */
  const layer = (page: number | null): Layer | null => { const l = pictured(page); return l && { ...l, gutter: view.gutterOf(page!), cut: bound() && !board(page!) }; };
  /** The board under a page that lies (or stands) on that side: none under a board. */
  const under = (page: number | null | undefined, inside: number): Layer | null => (bound() && page !== null && page !== undefined && !board(page) ? layer(inside) : null);
  const pictured = (page: number | null): Layer | null => {
    if (page === null) return null;
    const own = picture(page); if (own || !book.turning) return own;
    let best = -1; const same = book.display === 'spread' ? 2 : 1;
    // (Never a cover for a page of the book: that would show.)
    elements.forEach((_, i) => { if ((i - page) % same === 0 && book.isCover(i) === book.isCover(page) && (best < 0 || Math.abs(i - page) < Math.abs(best - page)) && picture(i)) best = i; });
    return best < 0 ? null : picture(best);
  };
  /** At rest with an open page still to be captured (the book was set to a far one): what was drawn last stays meanwhile. */
  const early = (): boolean => !book.turning && busy && open().some(p => elements[p] && !picture(p));
  let skipped = false;
  /** How far the book is from its place, CSS px (see offCentre), and what the host has been told. */
  let shift = 0, told = 0;
  function centre(f: Frame): void {
    const x = view.centred && book.display === 'spread' ? offCentre(f, elements.length, book.mesh, size.page.width) * size.page.width : 0;
    if (book.turning) { shift = x; return; }
    shift = Math.round(x); // (whole px, as everything that lies still)
    if (shift !== told) { told = shift; view.onshift?.(shift); }
  }

  function tick(): void {
    frame = 0;
    if (disposed || gl!.isContextLost()) return;
    book.advance(performance.now());
    view.draw();
    if (book.turning) schedule();
  }
  function schedule(): void { if (!frame) frame = requestAnimationFrame(tick); }

  /** Fingers the book has not decided about yet: their events go to it, but the page keeps them. */
  const waiting = new Set<number>();

  function onPointer(e: PointerEvent): void {
    if (disposed || gl!.isContextLost()) return;
    const type: Touch['type'] = e.type === 'pointerdown' ? 'down' : e.type === 'pointermove' ? 'move' : e.type === 'pointerup' ? 'up' : 'cancel';
    const id = e.pointerId;
    if (type !== 'down' && !fingers.has(id) && !waiting.has(id)) return;
    // On screen the canvas may be scaled by an ancestor's transform: back to its own CSS pixels.
    const r = canvas.getBoundingClientRect(), sx = r.width / (size.width || 1), sy = r.height / (size.height || 1);
    const batch = type === 'move' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    // What lies under the finger matters only where it comes down (and is looked up only there).
    const over = type === 'down' ? underPoint(e.clientX, e.clientY, pagesRoot(), elements) : undefined;
    const pointer: PointerKind = e.pointerType === 'mouse' || e.pointerType === 'pen' ? e.pointerType : 'touch';
    let answer: Answer = 'leave';
    for (const c of batch.length ? batch : [e]) {
      answer = book.touch({ type, id, x: (c.clientX - r.left) / sx - size.spine.x - shift, y: (c.clientY - r.top) / sy - size.spine.y, t: c.timeStamp, over, pointer });
    }
    if (book.turning) schedule(); // (a turn may start on any of these: a tap's on `up`)
    if (type === 'up' || type === 'cancel') { fingers.delete(id); waiting.delete(id); if (answer === 'take') e.preventDefault(); return; }
    if (answer === 'wait') { waiting.add(id); return; } // the page keeps the event: a tap still reaches a link
    if (answer === 'leave') { waiting.delete(id); return; }
    // Taken, now or on this move: the finger is the book's from here.
    waiting.delete(id);
    if (!fingers.has(id)) {
      fingers.add(id);
      try { target?.setPointerCapture(id); } catch { /* the pointer is already gone */ }
      view.draw();
    }
    e.preventDefault();
  }
  /**
   * With HTML-in-Canvas the pages inside the canvas are hit-tested (pointer, selection, the text under a point) only
   * once the browser is told where they are drawn. Done at rest, for the open pages: the others take no pointer events.
   */
  function placePages(left: number | null, right: number | null): void {
    const c = canvas as HTMLCanvasElement & { updateElementGeometry?(el: Element, options: { canvasTransform: DOMMatrix }): void };
    if (typeof c.updateElementGeometry !== 'function') return;
    for (const [i, x] of [[left, size.spine.x + shift - size.page.width], [right, size.spine.x + shift]] as const) {
      const el = i === null ? undefined : elements[i];
      if (el?.parentElement && canvas.contains(el.assignedSlot ?? el)) { try { c.updateElementGeometry(el, { canvasTransform: new DOMMatrix().translate(x, size.spine.y) }); } catch { /* not a drawable child (yet) */ } }
    }
  }
  /**
   * The selection over the open pages, where the browser does not paint it (pages inside the canvas): its rectangles
   * that fall on each page, in fractions of the page, in the page's `::selection` colour.
   */
  function selectionOn(open: [Highlight['page'], number | null][]): Highlight[] | null {
    const sel = canvas.ownerDocument.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const out: Highlight[] = [];
    for (const [side, index] of open) {
      const el = index === null ? undefined : elements[index];
      if (!el || !canvas.contains(el.assignedSlot ?? el)) continue; // drawn by the browser itself, or not open
      const box = el.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      const rects: Highlight['rects'] = [];
      const whole = canvas.ownerDocument.createRange(); whole.selectNodeContents(el);
      for (let i = 0; i < sel.rangeCount; i++) {
        // Only the part of the selection inside this page: a selection across pages (select all) would otherwise
        // bring the lines of pages not shown, which lie under the open ones.
        const range = sel.getRangeAt(i).cloneRange();
        if (!range.intersectsNode(el)) continue;
        if (range.compareBoundaryPoints(Range.START_TO_START, whole) < 0) range.setStart(whole.startContainer, whole.startOffset);
        if (range.compareBoundaryPoints(Range.END_TO_END, whole) > 0) range.setEnd(whole.endContainer, whole.endOffset);
        // Text only: a range that holds a whole element also reports that element's box (a paragraph, the page).
        for (const r of textRects(range)) {
          const x0 = Math.max(r.left, box.left), x1 = Math.min(r.right, box.right), y0 = Math.max(r.top, box.top), y1 = Math.min(r.bottom, box.bottom);
          if (x1 > x0 && y1 > y0) rects.push({ x: (x0 - box.left) / box.width, y: (y0 - box.top) / box.height, width: (x1 - x0) / box.width, height: (y1 - y0) / box.height });
        }
      }
      if (rects.length) out.push({ page: side, rects, color: selectionColor(el) });
    }
    return out.length ? out : null;
  }
  /** The rectangles of the text a range covers, without the boxes of elements it holds whole. */
  function textRects(range: Range): DOMRect[] {
    const out: DOMRect[] = [], start = range.commonAncestorContainer;
    const walk = canvas.ownerDocument.createTreeWalker(start.nodeType === Node.TEXT_NODE ? start.parentNode! : start, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!range.intersectsNode(n)) continue;
      const part = canvas.ownerDocument.createRange(), text = n as Text;
      part.setStart(text, n === range.startContainer ? range.startOffset : 0);
      part.setEnd(text, n === range.endContainer ? range.endOffset : text.length);
      out.push(...part.getClientRects());
    }
    return out;
  }
  function selectionColor(el: Element): Highlight['color'] {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(el, '::selection').backgroundColor);
    const a = m ? (m[4] === undefined ? 1 : Number(m[4])) : 0;
    // No colour of its own (transparent): a system-like blue, see-through.
    return m && a > 0 ? [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, Math.min(a, 0.5)] : [0, 120 / 255, 215 / 255, 0.35];
  }
  /** Whether the last frame drew a selection: then a change anywhere may have to take it away. */
  let highlighted = false;
  function onSelection(): void {
    if (book.turning) return;
    // A selection in an input or elsewhere in the document is none of the book's business.
    const sel = canvas.ownerDocument.getSelection(), inBook = (n: Node | null | undefined) => !!n && elements.some(el => el.contains(n));
    if (highlighted || inBook(sel?.anchorNode) || inBook(sel?.focusNode)) view.draw();
  }

  /** The tree the pages live in: the document, or the shadow root of a component the book is inside. */
  function pagesRoot(): Document | ShadowRoot {
    const r = (target ?? canvas).getRootNode();
    return r instanceof ShadowRoot && target ? r : r instanceof Document ? r : canvas.ownerDocument;
  }

  /** A link or an image dragged by the mouse would start the browser's own drag (and cancel the pointer). */
  function onDrag(e: Event): void { if (fingers.size || waiting.size) e.preventDefault(); }
  const TYPES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;

  function onLost(e: Event): void { e.preventDefault(); book.cancel(); fingers.clear(); waiting.clear(); cancelAnimationFrame(frame); frame = 0; }
  function onRestored(): void {
    if (disposed) return;
    capturer.dispose(); renderer.dispose(); captures.clear(); round++;
    capturer = createCapturer({ canvas, gl: gl!, backend }); renderer = createSheetRenderer(gl!);
    capture(); view.draw();
  }
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const view: View = {
    onrest: null, onpicture: null, onshift: null,
    centred: true,
    perspective: 0.4,
    paperColor: [0.984, 0.965, 0.918],
    showThrough: SHOW_THROUGH,
    edgeColor(index) {
      const el = elements[index], c = el && captures.get(el); if (!c?.texture || gl!.isContextLost()) return null;
      const { width, height } = c.size, buffer = gl!.createFramebuffer(), before = gl!.getParameter(gl!.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, px = new Uint8Array(height * 4);
      gl!.bindFramebuffer(gl!.READ_FRAMEBUFFER, buffer); gl!.framebufferTexture2D(gl!.READ_FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, c.texture, 0);
      const x = Math.round(width * 0.006); // (not the very edge: it may be half transparent)
      gl!.readPixels(book.display === 'spread' && index % 2 ? x : width - 1 - x, 0, 1, height, gl!.RGBA, gl!.UNSIGNED_BYTE, px);
      gl!.bindFramebuffer(gl!.READ_FRAMEBUFFER, before); gl!.deleteFramebuffer(buffer);
      const sum = [0, 0, 0]; let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 250) { n++; for (let k = 0; k < 3; k++) sum[k] += px[i + k]; }
      return n > height / 4 ? [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)] : null;
    },
    thickness: BOARD,
    gutter: null,
    gutterOf(index) { return book.isCover(index) ? 0 : view.gutter ?? GUTTER[book.paperOf(index)] ?? 0; },
    look: {},
    get ready() { return (async () => { let seen; do { seen = loading; await seen; } while (seen !== loading); })(); },
    setPages(next) { elements = [...next]; capture(); view.draw(); },
    resize(next) {
      const pageChanged = next.page.width !== size.page.width || next.page.height !== size.page.height || next.dpr !== size.dpr || next.inset !== size.inset || display !== book.display;
      display = book.display;
      size = { ...next, spine: { ...next.spine }, page: { ...next.page } };
      canvas.width = Math.max(1, Math.round(next.width * next.dpr)); canvas.height = Math.max(1, Math.round(next.height * next.dpr));
      if (pageChanged) capture();
      view.draw();
    },
    draw() {
      if (disposed || gl!.isContextLost()) return;
      const { dpr, spine, page } = size;
      if (page.width <= 0 || page.height <= 0) { gl!.clearColor(0, 0, 0, 0); gl!.clear(gl!.COLOR_BUFFER_BIT); return; }
      book.perspective = view.perspective;
      follow();
      const f = book.frame(); skipped = early();
      // (Pages the host shows by itself are the new ones already: they go to their place at once.)
      if (!skipped || !view.onrest) centre(f);
      if (skipped) return;
      settle(f);
      const thick = (page: number): number => (book.isCover(page) ? Math.max(0, view.thickness) * size.page.width : 0);
      const front = f.sheet ? layer(f.sheet.front) : null, standing = layer(f.standing ?? null);
      if (!book.turning && !view.onrest) placePages(f.left, f.under);
      const highlights = book.turning ? null : selectionOn([['left', f.left], ['under', f.under]]);
      highlighted = !!highlights;
      renderer.draw({
        sheet: { x: Math.round((spine.x + shift) * dpr), y: Math.round(spine.y * dpr), width: Math.round(page.width * dpr), height: Math.round(page.height * dpr) },
        perspective: view.perspective, paper: view.paperColor, showThrough: view.showThrough, look: book.display === 'single' && book.opening < 180 ? { ...LOOK_RAISED, ...view.look } : view.look, highlights,
        boards: { left: under(f.left, 1), right: under(f.under, elements.length - 2) }, left: layer(f.left), under: layer(f.under),
        // From the back to the front: the page that stands on the other half, then the one in the hand.
        sheets: [
          ...(under(f.standing, 1) && layer(0) ? [{ layer: layer(0)!, back: layer(1), mesh: raised(page, book.opening), sheetSize: page, thick: thick(0), still: true }] : []),
          ...(standing ? [{ layer: standing, back: layer(f.standingBack ?? null), mesh: raised(page, book.opening), sheetSize: page, thick: thick(f.standing!), still: true }] : []),
          ...(f.trailing ?? []).flatMap(t => { const l = layer(t.front); return l ? [{ layer: l, back: layer(t.back), mirror: t.mirror, mesh: t.mesh, sheetSize: book.pageSize, among: true, thick: thick(t.front) }] : []; }),
          ...(f.sheet && front ? [{ layer: front, back: layer(f.sheet.back), mirror: f.sheet.mirror, mesh: book.mesh, sheetSize: book.pageSize, among: !!f.trailing, thick: thick(f.sheet.front) }] : []),
        ],
      });
    },
    release() {
      for (const id of fingers) { try { target?.releasePointerCapture(id); } catch { /* already released */ } }
      fingers.clear(); waiting.clear();
      if (!book.turning) view.draw();
    },
    flip(direction, hand) {
      if (disposed || !book.flip(direction, performance.now(), hand)) return false;
      view.draw(); schedule();
      return true;
    },
    goToPage(page, options) {
      if (disposed || !book.goToPage(page, performance.now(), options)) return false;
      view.draw(); if (book.turning) schedule();
      return true;
    },
    attach(t) {
      view.detach(); target = t; for (const type of TYPES) t.addEventListener(type, onPointer); t.addEventListener('dragstart', onDrag);
      canvas.ownerDocument.addEventListener('selectionchange', onSelection);
    },
    detach() {
      if (target) { for (const type of TYPES) target.removeEventListener(type, onPointer); target.removeEventListener('dragstart', onDrag); }
      canvas.ownerDocument.removeEventListener('selectionchange', onSelection);
      target = null; fingers.clear(); waiting.clear();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const r of resting.values()) r.stop(); resting.clear();
      view.detach(); cancelAnimationFrame(frame); frame = 0;
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      capturer.dispose(); renderer.dispose(); captures.clear();
    },
  };
  return view;
}
