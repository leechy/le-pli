// The hero book turns by itself until the visitor takes over.
//
//  - one leaf every `interval`; after the last page it goes back to the first;
//  - a press, a release or a key on the book holds it for `resumeAfter`, then it carries on: the wait is
//    counted from the visitor's last input, so a long drag is not followed by a turn the moment it ends;
//  - stop() is the visitor's pause and is never undone by a timer;
//  - it does not turn while a leaf is already turning or while the tab is hidden;
//  - with "reduce motion" it never starts by itself, and follows that setting when it changes.

/** What the controller needs from <le-pli>. */
export interface TurnableBook extends HTMLElement {
  next(): boolean;
  page: number;
  readonly pageCount: number;
  readonly turning: boolean;
}

export interface AutoTurn {
  /** Whether the book is set to turn by itself (true also while it is briefly held after a touch). */
  readonly running: boolean;
  start(): void;
  stop(): void;
  dispose(): void;
}

export interface AutoTurnOptions {
  interval?: number;
  resumeAfter?: number;
  /** Where presses and keys count as the visitor taking over. Default: the book. */
  surface?: HTMLElement;
  /** Called whenever `running` changes. */
  onchange?: (running: boolean) => void;
}

const BUSY_RETRY = 250;

export function createAutoTurn(book: TurnableBook, options: AutoTurnOptions = {}): AutoTurn {
  const interval = options.interval ?? 4000;
  const resumeAfter = options.resumeAfter ?? 10000;
  const surface = options.surface ?? book;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  let running = false;
  let timer: number | undefined;

  const schedule = (delay: number) => {
    window.clearTimeout(timer);
    timer = running ? window.setTimeout(tick, delay) : undefined;
  };

  function tick(): void {
    if (document.hidden || book.turning) return schedule(BUSY_RETRY);
    if (book.pageCount > 1 && !book.next()) {
      // No next leaf: either the end of the book, or the book is not ready yet.
      if (book.page >= book.pageCount - 1) book.page = 0;
    }
    schedule(interval);
  }

  const set = (on: boolean) => {
    if (running === on) return;
    running = on;
    schedule(interval);
    options.onchange?.(running);
  };

  const hold = () => schedule(resumeAfter);
  const follow = () => set(!calm.matches);

  const INPUT = ['pointerdown', 'pointerup', 'pointercancel', 'keydown'] as const;
  for (const type of INPUT) surface.addEventListener(type, hold);
  calm.addEventListener('change', follow);
  follow();

  return {
    get running() { return running; },
    start: () => set(true),
    stop: () => set(false),
    dispose() {
      set(false);
      for (const type of INPUT) surface.removeEventListener(type, hold);
      calm.removeEventListener('change', follow);
    },
  };
}
