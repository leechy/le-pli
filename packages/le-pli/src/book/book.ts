// The book as state: which pages lie open, which leaf a finger takes, the fixed-step simulation of that leaf, and
// what the application is told. No DOM: touches come in with the caller's clock, `frame()` says what to draw.
import type { Size } from '../capture/types';
import { PAPERS, STEP, defaults, models, pointersAt, stepTime, type PaperModel, type Section, type TimedEvent } from '../paper';
import { JUMP_BEND, createJump, jumpLeaves, type Jump, type JumpLeaf, type JumpOptions } from './jump';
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
  /** Leaves on their way to their side while the next one is already being turned, the first of them first; or those of a jump, back to front. */
  trailing?: { front: number; back: number | null; mirror: boolean; mesh: PaperModel['mesh'] }[];
  /** Single display, the other half raised: the page turned last, standing on it, `opening` degrees from this one. */
  standing?: number;
  /** What is glued to the back of that page. */
  standingBack?: number;
}

export type Direction = 'forward' | 'backward';
export interface BookEvents {
  onpagechange?: ((d: { page: number; previous: number; reason: 'turn' | 'set' | 'jump' }) => void) | null;
  onturnstart?: ((d: { direction: Direction; leaf: number }) => void) | null;
  onturnend?: ((d: { direction: Direction; leaf: number; turned: boolean }) => void) | null;
}

/** How a hand that is not there turns a page: anything left out is as `next()` does it, by the edge, halfway down, straight across. */
export interface Hand {
  /** Where it takes the page, in fractions of it: x from the spine (1: the free edge), y from the top. Back with one page shown, only y counts. */
  finger?: { x: number; y: number } | null;
  /** How far down (or up, negative) it goes on the way, as a fraction of the page's height: the page then turns aslant. */
  drift?: number;
  /** How fast it goes: 1 as usual, 0.5 half as fast. From 0.2 to 3. */
  speed?: number;
  /** How long it stops halfway, ms. */
  pause?: number;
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
  /**
   * `pasted[i]`: page i is glued to the inside of a cover. A spread shows it like any page. With one page shown the
   * front endpaper is no page to stop at: it is the back of the cover. The back one is the last page before the cover, and
   * the two turn as one board.
   */
  setPages(papers: readonly (string | undefined)[], pasted?: readonly boolean[]): void;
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
   * Whether a finger that goes up or down over the book is the page's, to scroll it (default false: any finger turns). A
   * finger then takes a leaf only once it goes across; a mouse and a pen are not concerned. The host has to let the
   * browser scroll (`touch-action: pan-y`), and passes on the `cancel` it then gets.
   */
  readonly scrollThrough: boolean;
  setScrollThrough(on: boolean): void;
  /**
   * Single display: the angle the half of the book that is not shown stands at to the page, degrees (default 100; 180: flat
   * open). Raised toward the reader, a leaf that is turned leans on it instead of crossing a page nobody sees.
   */
  readonly opening: number;
  setOpening(degrees: number): void;
  /** How strong the perspective is that the leaf is drawn with (see the renderer's Scene): what is under a finger depends on it. */
  perspective: number;
  touch(t: Touch): Answer;
  /** Runs every fixed step due by `now` (same clock as the touches). */
  advance(now: number): void;
  frame(): Frame;
  /** Drops a turn in progress: the leaf goes back, `turnend` says `turned: false`. */
  cancel(): void;
  /** Turns a leaf with no finger (a tap, a button): false when one is turning already or there is none that way. */
  flip(direction: Direction, now: number, hand?: Hand): boolean;
  /**
   * Leafs through to a page, however far, in about a second: a stream of leaves, at most a dozen of them. While a page is
   * in the air, or another jump is under way, it waits for that; the last page asked for counts. For the application it
   * is one turn (`turnstart`, `turnend`), and touches on the way are left alone. False when a finger holds a page, or the
   * book is there already.
   */
  goToPage(page: number, now: number, options?: JumpOptions): boolean;
  /** The paper a page's leaf turns with: a name from PAPERS, or 'hard'. */
  paperOf(page: number): string;
  /** Whether a page is on a cover's leaf (a board): it looks like no other page. */
  isCover(page: number): boolean;
  /** The pages worth having pictures of, those needed first first: around the open ones, and on a jump all it shows. */
  needs(): number[];
}

export interface BookOptions {
  /** Each page's own paper, undefined where the page names none. */
  papers: readonly (string | undefined)[];
  /** Which pages are glued to a cover (see setPages). */
  pasted?: readonly boolean[];
  display?: Display;
  page?: number;
  /** The default paper: a name from PAPERS, or 'hard'. */
  paper?: string;
  values?: Record<string, number>;
  interaction?: Interaction;
  tapToTurn?: boolean;
  scrollThrough?: boolean;
  opening?: number;
}

/** The other half of the book by default, with one page shown, degrees: raised. */
export const OPENING = 100;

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
const TAP_MS = 400;
/** A turn with no finger: the hand goes to this far past the spine (fraction of the page width) in this long (ms). */
const FLIP_TO = 0.7, FLIP_MS = 450, RAISED_FLIP_MS = 300, LIFTED_FLIP_MS = 170, FLIP_SAMPLE = 8;
/** How much more a made-up hand takes the paper along the spine than a finger does, for a drift of a whole page (model units). */
const ASLANT = 130;
/** The id of the finger a flip makes up: no pointer has it (and not -1, which the models keep for "none"). */
const FLIP_ID = 2 ** 31 - 1;
/** A leaf let go of for the next one gets to its side this many times faster, and within this long (ms); so many at once. */
const HURRY = 3, HURRY_MS = 260, HURRY_MOST = 4;
/** This many pages on either side of the open one are kept at hand: two leaves turned in a row, both ways. */
const AROUND = 5;
/** A finger this near the leaf in the air, CSS px, is on it. */
const NEAR = 24;

/** A leaf that goes to its side by itself while the next is turned. What lay open under it, there, it still covers until then. */
interface Trailing { g: Gesture; from: number; done: number; right: boolean; base: Frame }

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
  let pasted: readonly boolean[] = [...(options.pasted ?? [])];
  let display: Display = options.display ?? 'spread';
  let paper = known(options.paper) ? options.paper! : 'book';
  let values: Record<string, number> = { ...options.values };
  let pageSize: Size = { width: 0, height: 0 };
  let gesture: Gesture | null = null;
  const clamp = (p: number): number => Math.max(0, Math.min(Math.max(0, papers.length - 1), Math.round(p) || 0));
  /**
   * Single display: a page glued to the back of the one before it is never shown by itself: the front endpaper behind the
   * cover, and the back cover behind its endpaper (one would be looking at the book from below). The book ends there.
   */
  const hidden = (p: number): boolean => p % 2 === 1 && !!(pasted[p] || pasted[p - 1]);
  /** Single display: the page to stop at that way from page p; null at the end of the book. */
  function beside(p: number, way: 1 | -1): number | null {
    let i = p + way; while (i >= 0 && i < papers.length && hidden(i)) i += way;
    return i >= 0 && i < papers.length ? i : null;
  }
  /** Single display: the page glued to the back of page p, if any: the other side of its leaf in a spread. */
  function backOf(p: number): number | null { return p % 2 === 0 && p + 1 < papers.length && (pasted[p] || pasted[p + 1]) ? p + 1 : null; }
  /** The paper a leaf turns with: glued together, a page and a cover are one board. */
  function paperOf(leaf: number): string { const other = display === 'single' ? backOf(leaf) : null; return other !== null && papers[other] === 'hard' ? 'hard' : leafPaper(leaf, papers, paper, display); }
  /** Page p, or the one next to it where p is no page to stop at. */
  function stop(p: number): number { const at = clamp(p); return display === 'single' && hidden(at) ? beside(at, 1) ?? beside(at, -1) ?? at : at; }
  /** The page the book is at after a leaf has turned that way. */
  function after(way: Direction): number {
    const by = way === 'forward' ? 1 : -1;
    return display === 'single' ? beside(page, by) ?? page : clamp(firstShown(spreadOf(page, display) + by, papers.length, display));
  }
  let page = stop(options.page ?? 0);
  const rod = models.rod();
  /** Models not in use: each leaf in the air has one of its own. */
  const free: PaperModel[] = [rod];
  function modelOf(kind: 'rod' | 'board'): PaperModel { const i = free.findIndex(m => m.name === kind); return i < 0 ? models[kind]() : free.splice(i, 1)[0]; }
  let trailing: Trailing[] = [];
  /** Fingers of a cancelled turn, or left to the page: their later moves must not start anything. */
  const ignored = new Set<number>();
  let interaction: Interaction = options.interaction ?? 'turn';
  let tapToTurn = options.tapToTurn ?? false;
  const angle = (d: number): number => (Number.isFinite(d) ? Math.max(90, Math.min(180, d)) : OPENING);
  let opening = angle(options.opening ?? OPENING);
  let scrollThrough = options.scrollThrough ?? false;
  /** A touch the book has not decided about yet: its events so far, the leaf it would take, what it came down on. */
  // (`held`: the finger is the book's, only which leaf it takes is open; `yields`: or it is the page's, if it goes up or down.)
  let pending: { id: number; taken: { direction: Direction; leaf: number } | 'aim'; events: Touch[]; over: Over; held: boolean; tap: boolean; yields?: boolean } | null = null;

  /** A jump on its way, from its first step on; and the one to make as soon as nothing is in the air. */
  let jump: { play: Jump; leaves: JumpLeaf[]; to: number; forward: boolean; start: number; from: Frame; there: Frame; leaf: number } | null = null;
  let queued: { page: number; options: JumpOptions } | null = null;

  /** Drops a touch not decided yet: from here it is the page's. */
  function drop(): void { if (pending) { ignored.add(pending.id); pending = null; } }

  /** Starts the turn of a leaf with a finger's first event. */
  function begin(t: Touch, taken: { direction: Direction; leaf: number }): void {
    if (gesture) handOff(gesture, taken.leaf);
    gesture = { ...taken, model: modelOf('rod'), start: 0, steps: 0, lastEventAt: 0, events: [], active: new Set(), edgeFrom: null, shift: 0, lifted: false, tap: null, scripted: false };
    restart(gesture, t);
    book.onturnstart?.({ ...taken });
  }
  /** The leaf flat again, its turn from `t` on (the same leaf: the application is told nothing new). */
  function restart(g: Gesture, t: Touch, own: Record<string, number> = {}): void {
    free.push(g.model);
    const { model, values: v } = modelFor(paperOf(g.leaf));
    const raised = display === 'single' && opening < 180;
    g.lifted = raised && g.direction === 'backward';
    model.reset(pageSize, { ...v, ...own }, raised ? { opening: (opening * Math.PI) / 180, turned: g.lifted } : undefined);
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
  function flipFrom(g: Gesture, now: number, hand: Hand = {}): void {
    const { x, y } = grip(g.direction, hand), down: Touch = { type: 'down', id: FLIP_ID, x, y, t: now };
    // A finger slides over the paper when it goes along the spine; a hand that means to go aslant takes the paper with it.
    const aslant = Number.isFinite(hand.drift) ? Math.min(1, Math.abs(hand.drift!)) : 0;
    restart(g, down, aslant ? { drag: 30 + ASLANT * aslant } : undefined); record(down); script(g, FLIP_ID, x, y, now, hand);
  }
  /** Where that hand takes the leaf. Never by the spine: there is too little of it there to turn. */
  function grip(direction: Direction, { finger }: Hand): { x: number; y: number } {
    const at = edge(direction);
    if (!finger || !Number.isFinite(finger.x) || !Number.isFinite(finger.y)) return at;
    const x = Math.max(0.3, Math.min(1, finger.x)) * (pageSize.width - 1), y = Math.max(0, Math.min(1, finger.y)) * pageSize.height;
    return { x: direction === 'forward' ? x : display === 'single' ? at.x : -x, y };
  }

  /** A tap on the page (or beside it): back on the left page and in a single page's first quarter, on everywhere else. */
  function tapped(at: Touch, now: number): void {
    const taken = take(at.x, at.y, display === 'single' ? (at.x < QUARTER * pageSize.width ? 1 : -1) : undefined);
    if (!taken || taken === 'aim') return;
    begin({ ...at, t: now }, taken); flipFrom(gesture!, now);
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
    const model = modelOf(name === 'hard' ? 'board' : 'rod');
    const own = { ...defaults(model), ...(name === 'hard' ? {} : PAPERS[name as keyof typeof PAPERS]) };
    for (const [k, v] of Object.entries(values)) if (k in own) own[k] = v;
    return { model, values: own };
  }

  function emitPage(previous: number, reason: 'turn' | 'set' | 'jump'): void { if (page !== previous) book.onpagechange?.({ page, previous, reason }); }

  /** The leaves of a jump from page a to page b, those shown, in the order they go. */
  function leavesTo(a: number, b: number): { leaf: number; sides: JumpLeaf }[] {
    const forward = b > a, all: number[] = [];
    if (display === 'single') { for (let p: number | null = Math.min(a, b); p !== null && p < Math.max(a, b); p = beside(p, 1)) all.push(p); }
    else for (let l = Math.min(spreadOf(a, display), spreadOf(b, display)); l < Math.max(spreadOf(a, display), spreadOf(b, display)); l++) all.push(l);
    if (!forward) all.reverse();
    return jumpLeaves(all.length).map(i => {
      const leaf = all[i], { front, back } = leafSides(leaf, papers.length, display);
      return { leaf, sides: { front, back: display === 'single' ? backOf(front) : back, hard: paperOf(leaf) === 'hard' } };
    });
  }
  function startJump(to: number, options: JumpOptions, now: number): void {
    const shownLeaves = leavesTo(page, to), leaves = shownLeaves.map(l => l.sides), forward = to > page, from = restAt(page);
    const angle = ((display === 'single' ? opening : 180) * Math.PI) / 180;
    const play = createJump({ leaves, forward, angle, page: pageSize, bend: options.bend ?? JUMP_BEND[display], finger: options.finger });
    jump = { play, leaves, to, forward, start: now, from, there: restAt(to), leaf: shownLeaves[0].leaf };
    book.onturnstart?.({ direction: forward ? 'forward' : 'backward', leaf: jump.leaf });
  }
  /** The jump is over: all of it down, or something else wants the book. */
  function endJump(): void {
    const { to, forward, leaf } = jump!, previous = page;
    // (The book is there already when it says so: whoever draws it then must not draw where it was.)
    jump = null; page = to;
    book.onturnend?.({ direction: forward ? 'forward' : 'backward', leaf, turned: true });
    emitPage(previous, 'jump');
  }
  function jumpFrame({ play, leaves, forward, from, there }: NonNullable<typeof jump>): Frame {
    // The side the leaves go from shows the next of them, after the last the page the jump goes to; the other side the
    // one that came down last.
    const next = play.waiting >= 0 ? leaves[play.waiting] : null, down = play.landed >= 0 ? leaves[play.landed] : null;
    const f: Frame = { left: null, under: forward ? (next ? next.front : there.under) : down ? down.front : from.under, sheet: null };
    const over = forward ? down : next, base = forward ? from : there;
    if (display === 'spread') f.left = over ? over.back : base.left;
    else if (opening < 180) {
      const standing = over ? over.front : base.standing, glued = over ? over.back ?? undefined : base.standingBack;
      if (standing !== undefined) f.standing = standing;
      if (glued !== undefined) f.standingBack = glued;
    }
    f.trailing = play.flying.map(({ leaf, mesh }) => ({ front: leaves[leaf].front, back: leaves[leaf].back, mirror: false, mesh }));
    return f;
  }

  /** Whatever is in the air is dropped. A turn has not happened; a jump, being nobody's hand, is simply at its end. */
  function cancel(): void {
    const next = queued; queued = null;
    drop();
    if (jump) endJump();
    cancelTurn();
    if (next) { const previous = page; page = stop(next.page); emitPage(previous, 'jump'); }
  }
  function cancelTurn(): void {
    for (const t of trailing) free.push(t.g.model);
    trailing = [];
    const g = gesture;
    if (!g) return;
    gesture = null; free.push(g.model);
    for (const id of g.active) ignored.add(id);
    book.onturnend?.({ direction: g.direction, leaf: g.leaf, turned: false });
  }

  /** Which leaf a finger coming down at (x, y) takes, if any; 'aim': the way it goes will say (`dx`, once it is known). */
  // Beside, above or below the pages (the caller sends only what falls on it) a finger takes the leaf on its side.
  function take(x: number, y: number, dx?: number, page = landing()): { direction: Direction; leaf: number } | 'aim' | null {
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
    const before = beside(page, -1), back = before !== null ? { direction: 'backward' as const, leaf: before } : null, on = beside(page, 1) !== null ? { direction: 'forward' as const, leaf: page } : null;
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
  function script(g: Gesture, id: number, x: number, y: number, t: number, hand: Hand): void {
    g.scripted = true;
    const own = (v: number | undefined, low: number, high: number, otherwise: number): number => (Number.isFinite(v) ? Math.max(low, Math.min(high, v!)) : otherwise);
    const speed = own(hand.speed, 0.2, 3, 1), stop = Math.round(own(hand.pause, 0, 5000, 0) / FLIP_SAMPLE), down = own(hand.drift, -1, 1, 0) * pageSize.height;
    const w = pageSize.width, from = toModel(g, { id, x, y }).x, raised = display === 'single' && opening < 180;
    // (With the other half raised the way ends at the spine, and at the page's edge back: as far one way as the other.)
    const to = g.lifted ? 0.92 * w : raised ? 0 : -FLIP_TO * w, n = Math.round((g.lifted ? LIFTED_FLIP_MS : raised ? RAISED_FLIP_MS : FLIP_MS) / FLIP_SAMPLE / speed); // (going, a page clears the view at once; coming, only when it is down)
    const smooth = (k: number): number => k * k * (3 - 2 * k), plain = speed === 1 && !stop && !down;
    for (let i = 1; i <= n + stop; i++) {
      // Eases out: the hand slows to the end. One with a way of its own sets off gently too, or its way would not be seen;
      // with a stop halfway it comes to rest there, and sets off again.
      const k = Math.min(i, Math.max(n / 2, i - stop)) / n, e = plain ? 1 - (1 - k) * (1 - k) : !stop ? smooth(k) : k < 0.5 ? smooth(2 * k) / 2 : 0.5 + smooth(2 * k - 1) / 2;
      // Up or down it goes on its way to the spine, where the paper turns aslant with it; beyond, straight on.
      const at = from + (to - from) * e, aside = down * Math.min(1, (from - at) / (from - Math.max(0, to)) || 0);
      record({ type: 'move', id, x: fromModel(g, at), y: y + aside, t: t + i * FLIP_SAMPLE });
    }
    record({ type: 'up', id, x: fromModel(g, to), y: y + down, t: t + (n + stop) * FLIP_SAMPLE });
  }

  /** A page turning on its own, caught: the made-up hand lets go now, and what it was still to do is dropped. */
  function unscript(g: Gesture, t: number): void {
    const now = Math.max(t - g.start, g.steps ? stepTime(g.steps) + 0.001 : 0);
    g.events = g.events.filter(e => e.t <= now);
    // (Its `up` was among what is dropped: whoever is down now, by the events that are left.)
    for (const { id } of pointersAt(g.events, now)) g.events.push({ t: now, id, type: 'up', x: 0, y: 0 });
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
    gesture = null; free.push(g.model);
    end(g, turned);
  }
  /** A turn is over for the application: the leaf lies, or will in a moment, where it goes. */
  function end(g: Gesture, turned: boolean): void {
    const previous = page;
    if (turned) page = after(g.direction); // (before it is told: see endJump)
    book.onturnend?.({ direction: g.direction, leaf: g.leaf, turned });
    emitPage(previous, 'turn');
  }

  /** Nobody holds the leaf in the air: it goes to its side by itself, or a finger may still catch it. */
  const flying = (g: Gesture | null): g is Gesture => !!g && (g.scripted || g.active.size === 0);
  /** Which side the leaf in the air is going to: whether its page will have been turned. */
  function willTurn(g: Gesture): boolean {
    if (g.scripted) return true;
    const to = g.model.land ? g.model.land() : g.model.settled ?? 'returned';
    return to === (g.lifted ? 'returned' : 'flipped');
  }
  /** The page that lies open once the leaf in the air is down. */
  function landing(): number {
    if (!flying(gesture) || !willTurn(gesture)) return page;
    return after(gesture.direction);
  }
  /** Whether (x, y) is on the leaf in the air, as it is seen from above. */
  function onLeaf(g: Gesture, x: number, y: number): boolean {
    const { width, height } = pageSize, p = g.model.mesh.positions, sign = g.direction === 'backward' && !g.lifted ? -1 : 1;
    if (y < -NEAR || y > height + NEAR) return false;
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const k = book.perspective > 0 ? 1 / Math.max(0.1, 1 - (p[i + 2] * book.perspective) / height) : 1, at = width / 2 + (p[i] * sign - width / 2) * k;
      left = Math.min(left, at); right = Math.max(right, at);
    }
    // One page shown: the quarter by the spine is for the previous page, whatever leans over it.
    if (display === 'single' && x >= 0 && x < QUARTER * width) return false;
    return x > left - NEAR && x < right + NEAR;
  }
  /** The next leaf is taken while this one is in the air: it finishes by itself, and for the application it has. */
  function handOff(g: Gesture, next: number): void {
    const base = plain(), turned = willTurn(g);
    gesture = null;
    if (next === g.leaf) { free.push(g.model); end(g, turned); return; } // (the same leaf back again: it cannot be in two places)
    const right = g.direction === 'forward' ? !turned : turned;
    trailing.push({ g, from: NaN, done: 0, right, base });
    if (trailing.length > HURRY_MOST) free.push(trailing.shift()!.g.model);
    end(g, turned);
  }

  /** What to draw, but for the leaves that still go to their side. */
  function plain(): Frame { return restAt(page, gesture); }
  /** … with the book at page `page`, and the leaf of `g` in the air. */
  function restAt(page: number, g: Gesture | null = null): Frame {
    const count = papers.length, spread = spreadOf(page, display), open = shown(spread, count, display);
    const leaning = display === 'single' && opening < 180 ? beside(g?.direction === 'backward' ? g.leaf : page, -1) : null; // (the one before is in the hand)
    const glued = leaning === null ? null : backOf(leaning), standing = leaning === null ? {} : { standing: leaning, ...(glued === null ? {} : { standingBack: glued }) };
    if (!g) return { left: open.left, under: open.right, sheet: null, ...standing };
    const sides = leafSides(g.leaf, count, display);
    if (display === 'single') {
      return g.direction === 'forward'
        ? { left: null, under: beside(page, 1), sheet: { front: g.leaf, back: backOf(g.leaf), mirror: false }, ...standing }
        : { left: null, under: open.right, sheet: g.lifted ? { front: g.leaf, back: backOf(g.leaf), mirror: false } : { front: backOf(g.leaf) ?? g.leaf, back: g.leaf, mirror: true }, ...standing };
    }
    return g.direction === 'forward'
      ? { left: open.left, under: shown(spread + 1, count, display).right, sheet: { front: sides.front, back: sides.back, mirror: false } }
      : { left: shown(spread - 1, count, display).left, under: open.right, sheet: { front: sides.back ?? sides.front, back: sides.front, mirror: true } };
  }

  /** With nothing in the air: off to page `to`. */
  function goTo(to: number, options: JumpOptions, now: number): boolean {
    to = stop(to);
    if (to === page) return false;
    if (spreadOf(to, display) !== spreadOf(page, display)) startJump(to, options, now);
    else { const previous = page; page = to; emitPage(previous, 'jump'); } // the other page of the open spread
    return true;
  }

  const book: Book = {
    perspective: 0,
    get page() { return page; },
    get display() { return display; },
    get paper() { return paper; },
    get pageCount() { return papers.length; },
    get turning() { return gesture !== null || trailing.length > 0 || jump !== null || queued !== null; },
    get pageSize() { return { ...pageSize }; },
    get mesh() { return (gesture?.model ?? rod).mesh; },
    get section() { return gesture?.model.section ?? null; },
    onpagechange: null, onturnstart: null, onturnend: null,

    setPages(next, glued = []) {
      cancel();
      papers = [...next]; pasted = [...glued];
      const previous = page; page = stop(page); emitPage(previous, 'set');
    },
    setPage(p) {
      queued = null; cancel();
      const previous = page; page = stop(p); emitPage(previous, 'set');
    },
    setDisplay(d) { if (d === display) return; cancel(); display = d; const previous = page; page = stop(page); emitPage(previous, 'set'); },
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
    get scrollThrough() { return scrollThrough; },
    setScrollThrough(on) { if (!!on === scrollThrough) return; drop(); scrollThrough = !!on; },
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
      if (jump || queued) { if (t.type === 'down') { ignored.add(t.id); return 'leave'; } if (!gesture) return 'leave'; }
      if (pending) {
        if (t.id !== pending.id) { if (t.type === 'down') ignored.add(t.id); return 'leave'; } // one finger at a time while deciding
        const p = pending;
        const d0 = p.events[0];
        if (p.held) {
          if (t.type === 'up' || t.type === 'cancel') {
            pending = null;
            if (t.type === 'up' && p.tap && t.t - d0.t <= TAP_MS) tapped(d0, t.t);
            return 'take';
          }
          const dx = t.x - d0.x;
          if (gesture && flying(gesture) && Math.abs(dx) >= AIM && (!p.yields || Math.abs(dx) > Math.abs(t.y - d0.y)) && onLeaf(gesture, d0.x, d0.y)) { // it was no tap: the leaf in the air is caught
            pending = null; if (gesture.scripted) unscript(gesture, t.t);
            record({ ...d0, t: t.t - 8 }); return record(t);
          }
          // (Where the page may be scrolled, only more across than up or down: the rest is not the book's.)
          const across = Math.abs(dx) >= AIM && (!p.yields || Math.abs(dx) > Math.abs(t.y - d0.y));
          const taken = !across ? null : p.taken === 'aim' ? take(d0.x, d0.y, dx) : p.taken;
          if (!taken || taken === 'aim') return 'take'; // not yet, or there is no page that way
          // From where it came down, but as of now: what it did before it moved is not to be lived through again.
          const from: Touch = { ...d0, t: t.t - 8 };
          pending = null;
          if (!flying(gesture) || taken.leaf !== gesture.leaf) begin(from, taken); else if (gesture.scripted) unscript(gesture, t.t); // (or it is the one in the air)
          record(from); return record(t);
        }
        if (t.type === 'up' || t.type === 'cancel') { // a tap: the page's, unless it is for turning
          pending = null;
          if (t.type === 'up' && p.tap && t.t - d0.t <= TAP_MS) tapped(d0, t.t);
          return 'leave';
        }
        p.events.push(t);
        const gone = Math.hypot(t.x - d0.x, t.y - d0.y);
        if (gone < DECIDE) return 'wait';
        // Decided: a drag from a control turns; from text (in `read`) only a flick does.
        pending = null;
        const flick = (gone / Math.max(1, t.t - d0.t)) * 1000 / pageSize.width >= FLICK;
        if (p.over !== 'control' && !flick) { ignored.add(t.id); return 'leave'; }
        const taken = p.taken === 'aim' ? take(d0.x, d0.y, t.x - d0.x || 1) : p.taken;
        if (!taken || taken === 'aim') { ignored.add(t.id); return 'leave'; }
        if (!flying(gesture) || taken.leaf !== gesture.leaf) begin(d0, taken); else if (gesture.scripted) unscript(gesture, t.t);
        for (const e of p.events) record(e);
        return 'take';
      }
      // A finger that comes down beside the leaf in the air is for the next one, and that one gets on with it.
      const yields = scrollThrough && t.type === 'down' && (t.pointer ?? 'touch') === 'touch';
      if (!gesture || (t.type === 'down' && flying(gesture) && (tapToTurn || yields || !onLeaf(gesture, t.x, t.y)))) {
        if (t.type !== 'down') return 'leave';
        const taken = take(t.x, t.y);
        if (!taken && !(gesture && (tapToTurn || yields))) return 'leave';
        const over = off(t.x, t.y) ? 'blank' : t.over ?? 'blank';
        // Off the pages and on blank space the leaf is taken. A control waits for a tap or a drag (in every mode).
        // Text comes first, up to the edge of the page: it is the leaf's in `turn`, waits for a flick or the finger along
        // the line in `read`, and is the selection's in `select`.
        const answer: Answer = over === 'blank' ? 'take' : over === 'control' ? 'wait'
          : interaction === 'select' ? 'leave' : interaction === 'read' ? 'wait' : 'take';
        if (answer === 'leave') { ignored.add(t.id); return 'leave'; }
        // A tap turns wherever the finger has nothing else to do: on a control it is the control's, on text to be selected the selection's.
        const tap = tapToTurn && over !== 'control';
        if (answer === 'wait') { if (!taken) return 'leave'; pending = { id: t.id, taken, events: [t], over, held: false, tap }; return 'wait'; }
        // Which leaf, the way the finger goes will say. (With taps on, so it is while a leaf is in the air: a second tap is not to catch it.)
        if (!taken || taken === 'aim' || (tap && gesture)) { pending = { id: t.id, taken: 'aim', events: [t], over, held: true, tap, yields }; return 'take'; }
        if (yields) { pending = { id: t.id, taken: gesture ? 'aim' : taken, events: [t], over, held: true, tap, yields }; return 'take'; }
        if (gesture && taken.leaf === gesture.leaf) { if (gesture.scripted) unscript(gesture, t.t); return record(t); } // the same leaf again: caught
        begin(t, taken);
        if (tap) gesture!.tap = { x: t.x, y: t.y, t: t.t };
      } else if (gesture.scripted && t.type === 'down') unscript(gesture, t.t); // a finger catches it
      const g = gesture!, tap = g.tap;
      if (tap && ((t.type === 'down' && g.active.size > 0) || t.type === 'cancel' || Math.hypot(t.x - tap.x, t.y - tap.y) >= DECIDE || t.t - tap.t > TAP_MS)) g.tap = null;
      // A tap let go: the page turns as a hand turns it, by the edge (the leaf has hardly moved under the tap).
      if (g.tap && t.type === 'up' && g.active.size === 1 && g.active.has(t.id)) { flipFrom(g, t.t); return 'take'; }
      return record(t);
    },

    advance(now) {
      for (const t of [...trailing]) {
        if (Number.isNaN(t.from)) t.from = now;
        const due = Math.floor((now - t.from) / (STEP * 1000)) * HURRY;
        for (; t.done < due && !(t.g.model.settled && t.done > 1); t.done++) t.g.model.step(STEP, t.g.scripted ? pointersAt(t.g.events, stepTime(++t.g.steps)).map(p => toModel(t.g, p)) : []);
        if (t.done > 1 && t.g.model.settled || now - t.from > HURRY_MS) { trailing.splice(trailing.indexOf(t), 1); free.push(t.g.model); }
      }
      if (jump) {
        const t = now - jump.start;
        if (t < jump.play.total) { jump.play.at(Math.max(0, t)); return; }
        endJump();
      }
      if (queued && !gesture && !trailing.length) {
        const { page: to, options } = queued; queued = null;
        if (!goTo(to, options, now)) return;
      }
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
      if (jump) return jumpFrame(jump);
      const f = plain();
      if (!trailing.length) return f;
      // Until the first of them is down, what lay on the side they go to still lies there.
      const { right, base } = trailing[0];
      if (right) f.under = base.under; else { f.left = base.left; delete f.standing; delete f.standingBack; Object.assign(f, base.standing === undefined ? {} : { standing: base.standing, ...(base.standingBack === undefined ? {} : { standingBack: base.standingBack }) }); }
      f.trailing = trailing.map(t => ({ ...t.base.sheet!, mesh: t.g.model.mesh }));
      return f;
    },

    cancel,

    flip(direction, now, hand) {
      if (jump || queued || (gesture && !flying(gesture)) || pending || pageSize.width <= 0) return false;
      const { x, y } = edge(direction), taken = take(x, y);
      if (!taken || taken === 'aim' || taken.direction !== direction) return false;
      begin({ type: 'down', id: FLIP_ID, x, y, t: now }, taken); flipFrom(gesture!, now, hand);
      return true;
    },

    goToPage(to, now, options = {}) {
      if (!Number.isFinite(to) || papers.length === 0 || pageSize.width <= 0) return false;
      if (pending || (gesture && !flying(gesture))) return false;
      if (jump || gesture || trailing.length) { queued = { page: to, options }; return true; }
      return goTo(to, options, now);
    },

    paperOf(p) { const name = paperOf(display === 'spread' ? Math.floor(p / 2) : p); return known(name) ? name : paper; },
    isCover(p) { return paperOf(display === 'spread' ? Math.floor(p / 2) : p) === 'hard' || !!pasted[p]; },

    needs() {
      const out = new Set<number>(), add = (p: number | null | undefined): void => { if (p !== null && p !== undefined && p >= 0 && p < papers.length) out.add(p); };
      const near = (at: number): void => {
        const { left, right } = shown(spreadOf(at, display), papers.length, display); add(right); add(left);
        for (let i = 1; i <= AROUND; i++) { add(at + i); add(at - i); }
      };
      if (!jump) { near(page); return [...out]; }
      // Those it starts with are at hand already (they were around); then the first few leaves, where it ends, the rest.
      const { leaves, forward, from, there } = jump, sides = leaves.flatMap(l => (forward ? [l.front, l.back] : [l.back, l.front]));
      for (const f of [from, there]) { if (f === there) sides.slice(0, 8).forEach(add); add(f.under); add(f.left); add(f.standing); add(f.standingBack); }
      sides.forEach(add);
      return [...out];
    },
  };
  return book;
}
