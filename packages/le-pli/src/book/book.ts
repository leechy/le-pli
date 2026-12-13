// The book as state: which pages lie open, which leaf a finger takes, the fixed-step simulation of that leaf, and
// what the application is told. No DOM: touches come in with the caller's clock, `frame()` says what to draw.
import type { Size } from '../capture/types';
import { PAPERS, STEP, defaults, models, pointersAt, stepTime, type PaperModel, type TimedEvent } from '../paper';
import { firstShown, leafPaper, leafSides, shown, spreadOf, type Display } from './leaves';

/** What a touch is for, as the application wants it: turning pages, reading (a finger along the text), selecting. */
export type Interaction = 'turn' | 'read' | 'select';
/** What lies under a finger that comes down: text, something with its own behaviour (a link, a button), or nothing. */
export type Over = 'text' | 'control' | 'blank';
export type PointerKind = 'touch' | 'pen' | 'mouse';
/** The book's answer to a touch: it has the leaf, it has not decided yet, or the touch is not its (it is the page's). */
export type Answer = 'take' | 'wait' | 'leave';

/**
 * A finger. CSS px: x from the spine (negative to its left), y from the top of the pages; t in ms on the caller's
 * clock. On `down`, what lies under it and what it is (default: blank, touch).
 */
export interface Touch { type: 'down' | 'move' | 'up' | 'cancel'; id: number; x: number; y: number; t: number; over?: Over; pointer?: PointerKind }

/** What to draw, as page indices: a page lying left of the spine, one lying right of it, and the leaf in the air. */
export interface Frame {
  left: number | null;
  under: number | null;
  /** `front` faces up where the leaf lay before the turn; `mirror`: it lay left of the spine. Its mesh is `book.mesh`. */
  sheet: { front: number; back: number | null; mirror: boolean } | null;
}

export type Direction = 'forward' | 'backward';
export interface BookEvents {
  onpagechange?: ((d: { page: number; previous: number; reason: 'turn' | 'set' }) => void) | null;
  onturnstart?: ((d: { direction: Direction; leaf: number }) => void) | null;
  onturnend?: ((d: { direction: Direction; leaf: number; turned: boolean }) => void) | null;
}

export interface Book extends BookEvents {
  readonly page: number;
  readonly display: Display;
  readonly paper: string;
  readonly pageCount: number;
  readonly turning: boolean;
  readonly pageSize: Size;
  /** The turning leaf's mesh, in page units (CSS px), the spine at x = 0. */
  readonly mesh: PaperModel['mesh'];
  setPages(papers: readonly (string | undefined)[]): void;
  setPage(page: number): void;
  setDisplay(display: Display): void;
  setPaper(name: string): void;
  setPageSize(size: Size): void;
  /** Model parameters over the paper's own (the stand's sliders); applies from the next turn. */
  setValues(values: Record<string, number>): void;
  /** The interaction mode (default `turn`). Changing it drops a touch not decided yet. */
  readonly interaction: Interaction;
  setInteraction(mode: Interaction): void;
  /** Width of the grab zone along the outer edges of the open pages, CSS px; null: max(48, 12% of the page width). */
  setGrab(px: number | null): void;
  /** The grab zones, as x ranges from the spine: where a touch always takes the leaf (in `select`, the only places). */
  grabZone(): { left: [number, number] | null; right: [number, number] | null };
  touch(t: Touch): Answer;
  /** Runs every fixed step due by `now` (same clock as the touches). */
  advance(now: number): void;
  frame(): Frame;
  /** Drops a turn in progress: the leaf goes back, `turnend` says `turned: false`. */
  cancel(): void;
}

export interface BookOptions {
  /** Each page's own paper, undefined where the page names none. */
  papers: readonly (string | undefined)[];
  display?: Display;
  page?: number;
  /** The default paper: a name from PAPERS, or 'hard'. */
  paper?: string;
  values?: Record<string, number>;
  interaction?: Interaction;
  grab?: number | null;
}

const MAX_SETTLE_MS = 5000;
/** A touch not decided yet decides once it has gone this far, CSS px. */
const DECIDE = 12;
/** In `read`, a touch from text that goes faster than this (page widths per second) is a flick: it turns. */
const FLICK = 1.2;
/** The grab zone, unless set: at least this wide (CSS px), or this fraction of the page's width. */
const GRAB_MIN = 48, GRAB_SHARE = 0.12;
/** Single display: a touch this close to the page's left edge, as a fraction of its width, turns back. */
const BACK_STRIP = 0.15;

interface Gesture {
  direction: Direction; leaf: number; model: PaperModel; start: number; steps: number; lastEventAt: number;
  events: TimedEvent[]; active: Set<number>;
  /** Single display, backward: where the finger came down (it is taken to hold the previous page's free edge). */
  edgeFrom: number | null;
}

const warned = new Set<string>();
function known(name: string | undefined): boolean { return name === 'hard' || (name !== undefined && name in PAPERS); }

export function createBook(options: BookOptions): Book {
  let papers = [...options.papers];
  let display: Display = options.display ?? 'spread';
  let paper = known(options.paper) ? options.paper! : 'book';
  let values: Record<string, number> = { ...options.values };
  let pageSize: Size = { width: 0, height: 0 };
  let gesture: Gesture | null = null;
  const clamp = (p: number): number => Math.max(0, Math.min(Math.max(0, papers.length - 1), Math.round(p) || 0));
  let page = clamp(options.page ?? 0);
  const rod = models.rod(), board = models.board();
  /** Fingers of a cancelled turn, or left to the page: their later moves must not start anything. */
  const ignored = new Set<number>();
  let interaction: Interaction = options.interaction ?? 'turn';
  let grab: number | null = options.grab ?? null;
  /** A touch the book has not decided about yet: its events so far, the leaf it would take, what it came down on. */
  let pending: { id: number; taken: { direction: Direction; leaf: number }; events: Touch[]; over: Over } | null = null;

  /** Drops a touch not decided yet: from here it is the page's. */
  function drop(): void { if (pending) { ignored.add(pending.id); pending = null; } }

  function zones(): { left: [number, number] | null; right: [number, number] | null } {
    const w = pageSize.width;
    if (w <= 0) return { left: null, right: null };
    const g = Math.min(w, grab ?? Math.max(GRAB_MIN, GRAB_SHARE * w)), open = shown(spreadOf(page, display), papers.length, display);
    if (display === 'single') return { left: page > 0 ? [0, BACK_STRIP * w] : null, right: open.right !== null ? [w - g, w] : null };
    return { left: open.left !== null ? [-w, -w + g] : null, right: open.right !== null ? [w - g, w] : null };
  }
  const inZone = (x: number): boolean => { const z = zones(); return (!!z.right && x >= z.right[0] && x <= z.right[1]) || (!!z.left && x >= z.left[0] && x <= z.left[1]); };

  /** Starts the turn of a leaf with a finger's first event. */
  function begin(t: Touch, taken: { direction: Direction; leaf: number }): void {
    const { model, values: v } = modelFor(leafPaper(taken.leaf, papers, paper, display));
    model.reset(pageSize, v);
    const edgeFrom = display === 'single' && taken.direction === 'backward' ? t.x : null;
    gesture = { ...taken, model, start: t.t, steps: 0, lastEventAt: 0, events: [], active: new Set(), edgeFrom };
    book.onturnstart?.({ ...taken });
  }

  /** Adds a finger's event to the turn in progress. */
  function record(t: Touch): Answer {
    const g = gesture!;
    if (t.type === 'down') g.active.add(t.id);
    else if (!g.active.has(t.id)) return 'leave';
    // Never earlier than a step already run: a replay of the same events must apply it at the same step.
    const floor = g.steps ? stepTime(g.steps) + 0.001 : 0;
    const at = Math.max(t.t - g.start, g.lastEventAt, floor);
    g.events.push({ t: at, id: t.id, type: t.type, x: t.x, y: t.y });
    g.lastEventAt = at;
    if (t.type === 'up' || t.type === 'cancel') g.active.delete(t.id);
    return 'take';
  }

  function modelFor(name: string): { model: PaperModel; values: Record<string, number> } {
    if (!known(name)) {
      if (!warned.has(name)) { warned.add(name); console.warn(`le-pli: unknown paper "${name}", using "${paper}"`); }
      name = paper;
    }
    const model = name === 'hard' ? board : rod;
    const own = { ...defaults(model), ...(name === 'hard' ? {} : PAPERS[name as keyof typeof PAPERS]) };
    for (const [k, v] of Object.entries(values)) if (k in own) own[k] = v;
    return { model, values: own };
  }

  function emitPage(previous: number, reason: 'turn' | 'set'): void { if (page !== previous) book.onpagechange?.({ page, previous, reason }); }

  function cancel(): void {
    drop();
    const g = gesture;
    if (!g) return;
    gesture = null;
    for (const id of g.active) ignored.add(id);
    book.onturnend?.({ direction: g.direction, leaf: g.leaf, turned: false });
  }

  /** Which leaf a finger coming down at (x, y) takes, if any. */
  function take(x: number, y: number): { direction: Direction; leaf: number } | null {
    const { width, height } = pageSize;
    if (width <= 0 || height <= 0 || y < 0 || y > height || papers.length === 0) return null;
    const spread = spreadOf(page, display), open = shown(spread, papers.length, display);
    if (display === 'spread') {
      // Forward only when the turn leads somewhere: the last leaf of an odd count has nothing after it.
      const next = shown(spread + 1, papers.length, display);
      if (x >= 0 && x <= width && open.right !== null && (next.left !== null || next.right !== null)) return { direction: 'forward', leaf: spread };
      if (x < 0 && x >= -width && open.left !== null) return { direction: 'backward', leaf: spread - 1 };
      return null;
    }
    if (x < 0 || x > width) return null;
    if (x < BACK_STRIP * width && page > 0) return { direction: 'backward', leaf: page - 1 };
    if (page + 1 < papers.length) return { direction: 'forward', leaf: page };
    return null;
  }

  /** The finger in the model's frame: a backward leaf is the model mirrored about the spine. */
  function toModel(g: Gesture, p: { id: number; x: number; y: number }): { id: number; x: number; y: number } {
    if (g.direction === 'forward') return p;
    if (g.edgeFrom !== null) return { ...p, x: pageSize.width - 2 * (p.x - g.edgeFrom) };
    return { ...p, x: -p.x };
  }

  function finish(g: Gesture): void {
    const turned = g.model.settled === 'flipped';
    gesture = null;
    book.onturnend?.({ direction: g.direction, leaf: g.leaf, turned });
    if (!turned) return;
    const previous = page, spread = spreadOf(page, display) + (g.direction === 'forward' ? 1 : -1);
    page = clamp(firstShown(spread, papers.length, display));
    emitPage(previous, 'turn');
  }

  const book: Book = {
    get page() { return page; },
    get display() { return display; },
    get paper() { return paper; },
    get pageCount() { return papers.length; },
    get turning() { return gesture !== null; },
    get pageSize() { return { ...pageSize }; },
    get mesh() { return (gesture?.model ?? rod).mesh; },
    onpagechange: null, onturnstart: null, onturnend: null,

    setPages(next) {
      cancel();
      papers = [...next];
      const previous = page; page = clamp(page); emitPage(previous, 'set');
    },
    setPage(p) {
      cancel();
      const previous = page; page = clamp(p); emitPage(previous, 'set');
    },
    setDisplay(d) { if (d === display) return; cancel(); display = d; },
    setPaper(name) {
      if (known(name)) { paper = name; return; }
      if (!warned.has(name)) { warned.add(name); console.warn(`le-pli: unknown paper "${name}", keeping "${paper}"`); }
    },
    setPageSize(size) {
      if (size.width === pageSize.width && size.height === pageSize.height) return;
      cancel(); pageSize = { width: size.width, height: size.height };
    },
    setValues(v) { values = { ...v }; },

    get interaction() { return interaction; },
    setInteraction(mode) { if (mode === interaction) return; drop(); interaction = mode; },
    setGrab(px) { grab = px === null || !Number.isFinite(px) ? null : Math.max(0, px); },
    grabZone: zones,

    touch(t) {
      // A new contact with the id of a cancelled one: the old contact's `up` was lost (a moved element, a lost context).
      if (t.type === 'down') {
        ignored.delete(t.id);
        // So is a waiting touch's: a new down with its id is a new touch (a mouse whose up went to a popup).
        if (pending?.id === t.id) pending = null;
      }
      if (ignored.has(t.id)) { if (t.type === 'up' || t.type === 'cancel') ignored.delete(t.id); return 'leave'; }
      if (pending) {
        if (t.id !== pending.id) { if (t.type === 'down') ignored.add(t.id); return 'leave'; } // one finger at a time while deciding
        const p = pending;
        if (t.type === 'up' || t.type === 'cancel') { pending = null; return 'leave'; } // a tap: the page's
        p.events.push(t);
        const d0 = p.events[0], gone = Math.hypot(t.x - d0.x, t.y - d0.y);
        if (gone < DECIDE) return 'wait';
        // Decided: a drag from a control turns; from text (in `read`) only a flick does.
        pending = null;
        const flick = (gone / Math.max(1, t.t - d0.t)) * 1000 / pageSize.width >= FLICK;
        if (p.over !== 'control' && !flick) { ignored.add(t.id); return 'leave'; }
        begin(d0, p.taken);
        for (const e of p.events) record(e);
        return 'take';
      }
      if (!gesture) {
        if (t.type !== 'down') return 'leave';
        const taken = take(t.x, t.y);
        if (!taken) return 'leave';
        const over = t.over ?? 'blank', zone = inZone(t.x), reading = interaction === 'read' && t.pointer !== 'mouse';
        // The grab zone always takes. Elsewhere: in `select` the touch is the text's; a control waits for a tap or a
        // drag (in every mode); in `read`, text waits for a flick or the finger along the line.
        const answer: Answer = zone ? 'take' : interaction === 'select' ? 'leave' : over === 'control' || (reading && over === 'text') ? 'wait' : 'take';
        if (answer === 'leave') { ignored.add(t.id); return 'leave'; }
        if (answer === 'wait') { pending = { id: t.id, taken, events: [t], over }; return 'wait'; }
        begin(t, taken);
      }
      return record(t);
    },

    advance(now) {
      const g = gesture;
      if (!g) return;
      const due = Math.floor((now - g.start) / (STEP * 1000));
      while (g.steps < due) {
        const t = stepTime(++g.steps);
        const down = pointersAt(g.events, t).map(p => toModel(g, p));
        g.model.step(STEP, down);
        if (down.length === 0 && g.active.size === 0 && t >= g.lastEventAt && (g.model.settled || t > g.lastEventAt + MAX_SETTLE_MS)) { finish(g); return; }
      }
    },

    frame() {
      const count = papers.length, spread = spreadOf(page, display), open = shown(spread, count, display), g = gesture;
      if (!g) return { left: open.left, under: open.right, sheet: null };
      const sides = leafSides(g.leaf, count, display);
      if (display === 'single') {
        return g.direction === 'forward'
          ? { left: null, under: shown(spread + 1, count, display).right, sheet: { front: sides.front, back: null, mirror: false } }
          : { left: null, under: open.right, sheet: { front: sides.front, back: sides.front, mirror: true } };
      }
      return g.direction === 'forward'
        ? { left: open.left, under: shown(spread + 1, count, display).right, sheet: { front: sides.front, back: sides.back, mirror: false } }
        : { left: shown(spread - 1, count, display).left, under: open.right, sheet: { front: sides.back ?? sides.front, back: sides.front, mirror: true } };
    },

    cancel,
  };
  return book;
}
