// A book that turns by itself, until somebody takes it over: for a home page, a shop window. In a file of its own
// (`le-pli/autoplay`), as few need it. It has no hold on the book but its public methods: next() with a hand of its
// own, never the same twice, on the same paper as a finger's.
import type { Hand, JumpOptions } from './book';

/** What it needs of a book: <le-pli> is one. */
export interface PlayableBook extends EventTarget {
  next(hand?: Hand): boolean;
  goToPage(page: number, options?: JumpOptions): boolean;
  readonly page: number;
  readonly pageCount: number;
  readonly turning: boolean;
}

export interface AutoplayOptions {
  /** From one turn's start to the next, ms (default 6000). Each time a little more or less: it is not a clock. */
  interval?: number;
  /** Where the page is taken, in fractions of it (x from the spine, y from the top). Left out: a different place each time. */
  finger?: { x: number; y: number } | null;
  /** The whole hand, for each turn: instead of the one made up here. */
  hand?: () => Hand;
  /** At the last page: leaf back to the first (default), or stop. */
  atEnd?: 'restart' | 'stop';
  /** After a touch or a key it carries on once nobody has touched the book for this long, ms. Left out: it has stopped. */
  resumeAfter?: number;
  /** Where touches and keys count as somebody taking over (default: the book). */
  surface?: HTMLElement;
  /** Whenever `running` changes: for a pause button. */
  onchange?: ((running: boolean) => void) | null;
}

export interface Autoplay {
  /** Whether it is set to turn by itself: true also while it waits after a touch, or for the book to be seen. */
  readonly running: boolean;
  start(): void;
  stop(): void;
  /** Stops for good and lets go of everything it listens to. */
  dispose(): void;
}

const INTERVAL = 6000, UNEVEN = 0.15;
/** The first turn comes sooner: whoever has just come should see that the book is alive. */
const FIRST = 0.4;
/** While something else is going on, look again after this long, ms. */
const BUSY = 250;

/**
 * A hand that takes the page anywhere: from 30 % of the way from the spine to the free edge, at any height, all places
 * alike. From there it goes aslant: the higher it took the page, the steeper down (from the very bottom, a little up), at
 * an angle that does not depend on how far from the spine that was. `finger`: the place, if it is not to be left to chance.
 */
export function anyHand(finger?: { x: number; y: number } | null, random: () => number = Math.random): Hand {
  const between = (a: number, b: number): number => a + (b - a) * random();
  const at = finger ?? { x: between(0.3, 1), y: between(0, 1) };
  const slant = at.y > 0.9 ? -between(0.12, 0.25) : Math.max(0.12, (1 - at.y) * between(0.8, 1));
  return { finger: at, drift: slant * at.x, speed: between(0.3, 0.5), ...(random() < 0.12 ? { pause: between(150, 450) } : {}) };
}

export function createAutoplay(book: PlayableBook, options: AutoplayOptions = {}): Autoplay {
  const interval = options.interval !== undefined && options.interval >= 0 ? options.interval : INTERVAL;
  const surface: EventTarget = options.surface ?? book, calm = matchMedia('(prefers-reduced-motion: reduce)');
  let running = false, seen = true, timer: ReturnType<typeof setTimeout> | undefined;

  const wait = (ms: number): void => { clearTimeout(timer); timer = running ? setTimeout(turn, ms) : undefined; };
  const pace = (): number => interval * (1 + UNEVEN * (2 * Math.random() - 1));

  function turn(): void {
    if (document.hidden || !seen || book.turning || book.pageCount < 2) { wait(BUSY); return; }
    const hand = options.hand ? options.hand() : anyHand(options.finger);
    const before = book.page;
    if (!book.next(hand)) {
      // Nowhere on: it is the end of the book.
      if (options.atEnd === 'stop') { set(false); return; }
      if (before === 0 || !book.goToPage(0, { finger: options.finger })) { wait(BUSY); return; }
    }
    wait(pace());
  }
  function set(on: boolean): void {
    if (on === running) return;
    running = on; wait(interval * FIRST);
    options.onchange?.(running);
  }
  /** A finger is down: it waits for what comes of it. One that scrolls the page the book is on (the browser takes it) is not a hand on the book. */
  let down = false;
  function pressed(): void {
    if (!running) return;
    down = true; clearTimeout(timer);
  }
  function ended(e: Event): void {
    if (!down) return;
    down = false; if (e.type === 'pointercancel') wait(pace()); else taken();
  }
  /** Somebody has the book: it is theirs, for a while or for good. */
  function taken(): void {
    if (!running) return;
    if (options.resumeAfter === undefined) set(false); else wait(options.resumeAfter);
  }
  const follow = (): void => set(!calm.matches);

  // (Not the wheel: a page scrolled past the book is not a hand on it.)
  const END = ['pointerup', 'pointercancel'] as const;
  surface.addEventListener('pointerdown', pressed, { passive: true }); surface.addEventListener('keydown', taken);
  for (const type of END) document.addEventListener(type, ended, { passive: true, capture: true }); // (it may end elsewhere)
  calm.addEventListener('change', follow);
  // Only while at least a part of it is on the screen.
  const watcher = book instanceof Element ? new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; }) : null;
  watcher?.observe(book as unknown as Element);
  follow(); // (with "reduce motion" it does not begin by itself; start() is somebody's wish)

  return {
    get running() { return running; },
    start: () => set(true),
    stop: () => set(false),
    dispose() {
      set(false);
      surface.removeEventListener('pointerdown', pressed); surface.removeEventListener('keydown', taken);
      for (const type of END) document.removeEventListener(type, ended, { capture: true });
      calm.removeEventListener('change', follow); watcher?.disconnect();
    },
  };
}
