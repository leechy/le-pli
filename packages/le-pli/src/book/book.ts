// The book as state: which pages lie open, which leaf a finger takes, the fixed-step simulation of that leaf, and
// what the application is told. No DOM: touches come in with the caller's clock, `frame()` says what to draw.
import type { Size } from '../capture/types';
import { PAPERS, STEP, defaults, models, pointersAt, stepTime, type PaperModel, type Section, type TimedEvent } from '../paper';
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
  /** For tools: the turning leaf's cross-section (models that have one), in the model's frame (`frame().sheet.mirror`). */
  readonly section: Section | null;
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
  /** Whether a tap on blank space (or the grab zone) turns the page, as a hand would (default false). */
  readonly tapToTurn: boolean;
  setTapToTurn(on: boolean): void;
  /** The grab zones, as x ranges from the spine: where a touch always takes the leaf (in `select`, the only places). */
  grabZone(): { left: [number, number] | null; right: [number, number] | null };
  touch(t: Touch): Answer;
  /** Runs every fixed step due by `now` (same clock as the touches). */
  advance(now: number): void;
  frame(): Frame;
  /** Drops a turn in progress: the leaf goes back, `turnend` says `turned: false`. */
  cancel(): void;
  /** Turns a leaf with no finger (a tap, a button): false when one is turning already or there is none that way. */
  flip(direction: Direction, now: number): boolean;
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
  tapToTurn?: boolean;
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
/** A tap: let go this soon (ms) without going DECIDE px. On blank space (or the grab zone) it turns the page. */
const TAP_MS = 300;
/** A turn with no finger: the hand goes to this far past the spine (fraction of the page width) in this long (ms). */
const FLIP_TO = 0.7, FLIP_MS = 450, FLIP_SAMPLE = 8;
/** The id of the finger a flip makes up: no pointer has it (and not -1, which the models keep for "none"). */
const FLIP_ID = 2 ** 31 - 1;

interface Gesture {
  direction: Direction; leaf: number; model: PaperModel; start: number; steps: number; lastEventAt: number;
  events: TimedEvent[]; active: Set<number>;
  /** Single display, backward: where the finger came down (it is taken to hold the previous page's free edge). */
  edgeFrom: number | null;
  /** A finger that came down beyond the leaf's free edge holds the edge: model x is this much less than its own. */
  shift: number;
  /** While it may still be a tap: where and when the finger came down. */
  tap: { x: number; y: number; t: number } | null;
  /** Turning on its own (a flip, a tap): no finger joins it. */
  scripted: boolean;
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
  let tapToTurn = options.tapToTurn ?? false;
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

  /** Starts the turn of a leaf with a finger's first event. */
  function begin(t: Touch, taken: { direction: Direction; leaf: number }): void {
    gesture = { ...taken, model: rod, start: 0, steps: 0, lastEventAt: 0, events: [], active: new Set(), edgeFrom: null, shift: 0, tap: null, scripted: false };
    restart(gesture, t);
    book.onturnstart?.({ ...taken });
  }
  /** The leaf flat again, its turn from `t` on (the same leaf: the application is told nothing new). */
  function restart(g: Gesture, t: Touch): void {
    const { model, values: v } = modelFor(leafPaper(g.leaf, papers, paper, display));
    model.reset(pageSize, v);
    Object.assign(g, { model, start: t.t, steps: 0, lastEventAt: 0, events: [], active: new Set(), tap: null });
    g.edgeFrom = display === 'single' && g.direction === 'backward' ? t.x : null;
    g.shift = 0;
    const x = toModel(g, t).x, edge = pageSize.width - 1;
    if (x > edge) g.shift = x - edge;
  }
  /** Where a hand with no finger takes the leaf that way: by its free edge, halfway down. */
  function edge(direction: Direction): { x: number; y: number } {
    const w = pageSize.width;
    return { x: direction === 'forward' ? w - 1 : display === 'single' ? 1 : -(w - 1), y: pageSize.height / 2 };
  }
  /** Turns the leaf from its edge as a hand would, from `now` on. */
  function flipFrom(g: Gesture, now: number): void {
    const { x, y } = edge(g.direction), down: Touch = { type: 'down', id: FLIP_ID, x, y, t: now };
    restart(g, down); record(down); script(g, FLIP_ID, x, y, now);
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
  // Beside, above or below the pages (the caller sends only what falls on it) a finger takes the leaf on its side.
  function take(x: number, y: number): { direction: Direction; leaf: number } | null {
    const { width, height } = pageSize;
    if (width <= 0 || height <= 0 || papers.length === 0) return null;
    const spread = spreadOf(page, display), open = shown(spread, papers.length, display);
    if (display === 'spread') {
      // Forward only when the turn leads somewhere: the last leaf of an odd count has nothing after it.
      const next = shown(spread + 1, papers.length, display);
      if (x >= 0 && open.right !== null && (next.left !== null || next.right !== null)) return { direction: 'forward', leaf: spread };
      if (x < 0 && open.left !== null) return { direction: 'backward', leaf: spread - 1 };
      return null;
    }
    // Single: the back strip and all left of the page turn back; above or below it, its left half does.
    const back = x < 0 || (y >= 0 && y <= height ? x < BACK_STRIP * width : x < width / 2);
    if (back) return page > 0 ? { direction: 'backward', leaf: page - 1 } : null;
    if (page + 1 < papers.length) return { direction: 'forward', leaf: page };
    return null;
  }
  /** Whether (x, y) lies off the open pages (beside, above or below them). */
  function off(x: number, y: number): boolean {
    const w = pageSize.width;
    return y < 0 || y > pageSize.height || x > w || x < (display === 'single' ? 0 : -w);
  }

  /**
   * Moves the hand from (x, y) over to past the spine and lets go, from `t` on: the leaf turns as under a finger.
   * Every event goes in now; the steps play them as time comes.
   */
  function script(g: Gesture, id: number, x: number, y: number, t: number): void {
    g.scripted = true;
    const w = pageSize.width, from = toModel(g, { id, x, y }).x, to = -FLIP_TO * w, n = Math.round(FLIP_MS / FLIP_SAMPLE);
    for (let i = 1; i <= n; i++) {
      const k = i / n, e = 1 - (1 - k) * (1 - k); // eases out: the hand slows to the end
      record({ type: 'move', id, x: fromModel(g, from + (to - from) * e), y, t: t + i * FLIP_SAMPLE });
    }
    record({ type: 'up', id, x: fromModel(g, to), y, t: t + n * FLIP_SAMPLE });
  }

  /** A page turning on its own, caught: the made-up hand lets go now, and what it was still to do is dropped. */
  function unscript(g: Gesture, t: number): void {
    const now = Math.max(t - g.start, g.steps ? stepTime(g.steps) + 0.001 : 0);
    g.events = g.events.filter(e => e.t <= now);
    for (const id of g.active) { g.events.push({ t: now, id, type: 'up', x: 0, y: 0 }); }
    g.active.clear(); g.lastEventAt = now; g.scripted = false;
  }

  /** The finger in the model's frame: a backward leaf is the model mirrored about the spine. */
  function toModel(g: Gesture, p: { id: number; x: number; y: number }): { id: number; x: number; y: number } {
    const x = g.direction === 'forward' ? p.x : g.edgeFrom !== null ? pageSize.width - 2 * (p.x - g.edgeFrom) : -p.x;
    return { ...p, x: x - g.shift };
  }
  /** toModel's inverse, for x. */
  function fromModel(g: Gesture, x: number): number {
    x += g.shift;
    if (g.direction === 'forward') return x;
    if (g.edgeFrom !== null) return g.edgeFrom + (pageSize.width - x) / 2;
    return -x;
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
    get section() { return gesture?.model.section ?? null; },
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
    get tapToTurn() { return tapToTurn; },
    setTapToTurn(on) { tapToTurn = !!on; },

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
        const over = off(t.x, t.y) ? 'blank' : t.over ?? 'blank';
        // Off the pages and on blank space the leaf is taken. A control waits for a tap or a drag (in every mode).
        // Text comes first, even in the grab zone: it is the leaf's in `turn`, waits for a flick or the finger along
        // the line in `read`, and is the selection's in `select`.
        const answer: Answer = over === 'blank' ? 'take' : over === 'control' ? 'wait'
          : interaction === 'select' ? 'leave' : interaction === 'read' ? 'wait' : 'take';
        if (answer === 'leave') { ignored.add(t.id); return 'leave'; }
        if (answer === 'wait') { pending = { id: t.id, taken, events: [t], over }; return 'wait'; }
        begin(t, taken);
        if (tapToTurn && over === 'blank') gesture!.tap = { x: t.x, y: t.y, t: t.t };
      } else if (gesture.scripted && t.type === 'down') unscript(gesture, t.t); // a finger catches it
      const g = gesture!, tap = g.tap;
      if (tap && ((t.type === 'down' && g.active.size > 0) || t.type === 'cancel' || Math.hypot(t.x - tap.x, t.y - tap.y) >= DECIDE || t.t - tap.t > TAP_MS)) g.tap = null;
      // A tap let go: the page turns as a hand turns it, by the edge (the leaf has hardly moved under the tap).
      if (g.tap && t.type === 'up' && g.active.size === 1 && g.active.has(t.id)) { flipFrom(g, t.t); return 'take'; }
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

    flip(direction, now) {
      if (gesture || pending || pageSize.width <= 0) return false;
      const { x, y } = edge(direction), taken = take(x, y);
      if (!taken || taken.direction !== direction) return false;
      begin({ type: 'down', id: FLIP_ID, x, y, t: now }, taken); flipFrom(gesture!, now);
      return true;
    },
  };
  return book;
}
