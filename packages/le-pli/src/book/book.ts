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
  /** Single display, the other half raised: the page turned last, standing on it, `opening` degrees from this one. */
  standing?: number;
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
  /** Whether a tap on blank space turns the page, as a hand would (default false). */
  readonly tapToTurn: boolean;
  setTapToTurn(on: boolean): void;
  /**
   * Single display: the angle the half of the book that is not shown stands at to the page, degrees (default 180: flat
   * open). Raised toward the reader, a leaf that is turned leans on it instead of crossing a page nobody sees.
   */
  readonly opening: number;
  setOpening(degrees: number): void;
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
  tapToTurn?: boolean;
  opening?: number;
}

const MAX_SETTLE_MS = 5000;
/** A touch not decided yet decides once it has gone this far, CSS px. */
const DECIDE = 12;
/** In `read`, a touch from text that goes faster than this (page widths per second) is a flick: it turns. */
const FLICK = 1.2;
/** Single display: a touch in the page's first or last part of this width turns back or on at once; between them its way says which. */
const QUARTER = 0.25;
/** … once it has gone this far along the page, CSS px. */
const AIM = 6;
/** A tap: let go this soon (ms) without going DECIDE px. On blank space it turns the page. */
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
  /** Turned back off the raised half: the model starts turned, and the leaf is back once it `returned`. */
  lifted: boolean;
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
  let tapToTurn = options.tapToTurn ?? false;
  const angle = (d: number): number => (Number.isFinite(d) ? Math.max(90, Math.min(180, d)) : 180);
  let opening = angle(options.opening ?? 180);
  /** A touch the book has not decided about yet: its events so far, the leaf it would take, what it came down on. */
  // (`held`: the finger is the book's, only which leaf it takes is open.)
  let pending: { id: number; taken: { direction: Direction; leaf: number } | 'aim'; events: Touch[]; over: Over; held: boolean } | null = null;

  /** Drops a touch not decided yet: from here it is the page's. */
  function drop(): void { if (pending) { ignored.add(pending.id); pending = null; } }

  /** Starts the turn of a leaf with a finger's first event. */
  function begin(t: Touch, taken: { direction: Direction; leaf: number }): void {
    gesture = { ...taken, model: rod, start: 0, steps: 0, lastEventAt: 0, events: [], active: new Set(), edgeFrom: null, shift: 0, lifted: false, tap: null, scripted: false };
    restart(gesture, t);
    book.onturnstart?.({ ...taken });
  }
  /** The leaf flat again, its turn from `t` on (the same leaf: the application is told nothing new). */
  function restart(g: Gesture, t: Touch): void {
    const { model, values: v } = modelFor(leafPaper(g.leaf, papers, paper, display));
    const raised = display === 'single' && opening < 180;
    g.lifted = raised && g.direction === 'backward';
    model.reset(pageSize, v, raised ? { opening: (opening * Math.PI) / 180, turned: g.lifted } : undefined);
    Object.assign(g, { model, start: t.t, steps: 0, lastEventAt: 0, events: [], active: new Set(), tap: null });
    g.edgeFrom = display === 'single' && g.direction === 'backward' && !g.lifted ? t.x : null;
    g.shift = 0;
    const x = toModel(g, t).x, edge = pageSize.width - 1;
    if (x > edge && !g.lifted) g.shift = x - edge;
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

  /** Which leaf a finger coming down at (x, y) takes, if any; 'aim': the way it goes will say (`dx`, once it is known). */
  // Beside, above or below the pages (the caller sends only what falls on it) a finger takes the leaf on its side.
  function take(x: number, y: number, dx?: number): { direction: Direction; leaf: number } | 'aim' | null {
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
    // Single: the outer quarters of the page say it by themselves, the first the previous page, the last this one.
    // Between them (and where there is no page that way) the way the finger goes does.
    const back = page > 0 ? { direction: 'backward' as const, leaf: page - 1 } : null, on = page + 1 < papers.length ? { direction: 'forward' as const, leaf: page } : null;
    if (x < 0) return back;
    if (x > width) return on;
    if (dx) return (dx > 0 ? back : on);
    return (x < QUARTER * width ? back : x > (1 - QUARTER) * width ? on : null) ?? (back || on ? 'aim' : null);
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
    const w = pageSize.width, from = toModel(g, { id, x, y }).x, to = g.lifted ? 0.85 * w : -FLIP_TO * w, n = Math.round(FLIP_MS / FLIP_SAMPLE);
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
    const x = g.direction === 'forward' || g.lifted ? p.x : g.edgeFrom !== null ? pageSize.width - gain(g.edgeFrom) * (p.x - g.edgeFrom) : -p.x;
    return { ...p, x: x - g.shift };
  }
  /** Single display, back: how much faster than the finger the page comes, so that what is left of the page from there is enough. */
  function gain(from: number): number { return Math.max(2, 1.5 / Math.max(0.15, 1 - from / pageSize.width)); }
  /** toModel's inverse, for x. */
  function fromModel(g: Gesture, x: number): number {
    x += g.shift;
    if (g.direction === 'forward' || g.lifted) return x;
    if (g.edgeFrom !== null) return g.edgeFrom + (pageSize.width - x) / gain(g.edgeFrom);
    return -x;
  }

  function finish(g: Gesture): void {
    const turned = g.model.settled === (g.lifted ? 'returned' : 'flipped');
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
    get tapToTurn() { return tapToTurn; },
    setTapToTurn(on) { tapToTurn = !!on; },
    get opening() { return opening; },
    setOpening(d) { const next = angle(d); if (next === opening) return; cancel(); opening = next; },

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
        const d0 = p.events[0];
        if (p.held) {
          if (t.type === 'up' || t.type === 'cancel') {
            pending = null;
            const on = take(d0.x, d0.y, -1);
            if (t.type === 'up' && tapToTurn && t.t - d0.t <= TAP_MS && on && on !== 'aim') { begin(t, on); flipFrom(gesture!, t.t); }
            return 'take';
          }
          const dx = t.x - d0.x, taken = Math.abs(dx) >= AIM ? take(d0.x, d0.y, dx) : null;
          if (!taken || taken === 'aim') return 'take'; // not yet, or there is no page that way
          // From where it came down, but as of now: what it did before it moved is not to be lived through again.
          const from: Touch = { ...d0, t: t.t - 8 };
          pending = null; begin(from, taken); record(from); return record(t);
        }
        if (t.type === 'up' || t.type === 'cancel') { pending = null; return 'leave'; } // a tap: the page's
        p.events.push(t);
        const gone = Math.hypot(t.x - d0.x, t.y - d0.y);
        if (gone < DECIDE) return 'wait';
        // Decided: a drag from a control turns; from text (in `read`) only a flick does.
        pending = null;
        const flick = (gone / Math.max(1, t.t - d0.t)) * 1000 / pageSize.width >= FLICK;
        if (p.over !== 'control' && !flick) { ignored.add(t.id); return 'leave'; }
        const taken = p.taken === 'aim' ? take(d0.x, d0.y, t.x - d0.x || 1) : p.taken;
        if (!taken || taken === 'aim') { ignored.add(t.id); return 'leave'; }
        begin(d0, taken);
        for (const e of p.events) record(e);
        return 'take';
      }
      if (!gesture) {
        if (t.type !== 'down') return 'leave';
        const taken = take(t.x, t.y);
        if (!taken) return 'leave';
        const over = off(t.x, t.y) ? 'blank' : t.over ?? 'blank';
        // Off the pages and on blank space the leaf is taken. A control waits for a tap or a drag (in every mode).
        // Text comes first, up to the edge of the page: it is the leaf's in `turn`, waits for a flick or the finger along
        // the line in `read`, and is the selection's in `select`.
        const answer: Answer = over === 'blank' ? 'take' : over === 'control' ? 'wait'
          : interaction === 'select' ? 'leave' : interaction === 'read' ? 'wait' : 'take';
        if (answer === 'leave') { ignored.add(t.id); return 'leave'; }
        if (answer === 'wait') { pending = { id: t.id, taken, events: [t], over, held: false }; return 'wait'; }
        if (taken === 'aim') { pending = { id: t.id, taken, events: [t], over, held: true }; return 'take'; }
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
      const leaning = display === 'single' && opening < 180 ? page - (g?.direction === 'backward' ? 2 : 1) : -1; // (the one before is in the hand)
      const standing = leaning >= 0 ? { standing: leaning } : {};
      if (!g) return { left: open.left, under: open.right, sheet: null, ...standing };
      const sides = leafSides(g.leaf, count, display);
      if (display === 'single') {
        return g.direction === 'forward'
          ? { left: null, under: shown(spread + 1, count, display).right, sheet: { front: sides.front, back: null, mirror: false }, ...standing }
          : { left: null, under: open.right, sheet: { front: sides.front, back: g.lifted ? null : sides.front, mirror: !g.lifted }, ...standing };
      }
      return g.direction === 'forward'
        ? { left: open.left, under: shown(spread + 1, count, display).right, sheet: { front: sides.front, back: sides.back, mirror: false } }
        : { left: shown(spread - 1, count, display).left, under: open.right, sheet: { front: sides.back ?? sides.front, back: sides.front, mirror: true } };
    },

    cancel,

    flip(direction, now) {
      if (gesture || pending || pageSize.width <= 0) return false;
      const { x, y } = edge(direction), taken = take(x, y);
      if (!taken || taken === 'aim' || taken.direction !== direction) return false;
      begin({ type: 'down', id: FLIP_ID, x, y, t: now }, taken); flipFrom(gesture!, now);
      return true;
    },
  };
  return book;
}
