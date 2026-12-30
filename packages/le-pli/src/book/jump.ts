// A jump over many pages: a stream of leaves going over one after another. However many there are between, only a few
// are shown. They follow drawn curves, not the paper model: a bundle never tangles, and hundreds cost what a dozen do.
import type { Size } from '../capture/types';
import type { PaperModel } from '../paper';

export interface JumpOptions {
  /**
   * Where the thumb holds the paper back, in fractions of the page: x from the spine, y from the top. Left out, it is
   * somewhere on the lower part of the page, in a different place every time.
   */
  finger?: { x: number; y: number } | null;
  /** How much the leaves curl: 0 (stiff) … 1.2. Default 0.6 on a spread, 0.4 with one page shown. */
  bend?: number;
}

/** A leaf that is shown in the air: its pages, and whether it is a board (a cover). */
export interface JumpLeaf { front: number; back: number | null; hard: boolean }

export interface Jump {
  /** How long it takes, ms. */
  readonly total: number;
  /** Moves the leaves to `t` ms from the start. */
  at(t: number): void;
  /** Those in the air, from the farthest back to the one in front: which leaf, and its mesh. */
  readonly flying: { leaf: number; mesh: PaperModel['mesh'] }[];
  /** The first leaf that has not started yet, and the last that is down; -1 for none. */
  readonly waiting: number;
  readonly landed: number;
}

/** At most this many leaves are shown. */
export const JUMP_MOST = 12;
export const JUMP_BEND = { spread: 0.6, single: 0.4 } as const;
/** One leaf's way over, ms; how far apart they start, and all of them together at the most. A board is slower … */
const EACH = 560, APART = 95, SPAN = 640, BOARD = 700;
/** … and is given room, ms: paper must not go through it. More after it, as the root of what follows runs ahead, the more it bends. */
const BEFORE = 200, AFTER = 240, AFTER_BENT = 180;
/** How far the paper's height above the finger or below it lets it run ahead (of the whole way). */
const LEAN = 0.17;
/** CSS px between leaves that lie on each other. */
const THICK = 0.6;
const COLS = 41, ROWS = 9;

/**
 * Which of `n` leaves are shown, in the order they go: all of a few; of many the first two (their pages are at hand),
 * the last, and some from between, evenly.
 */
export function jumpLeaves(n: number, most = JUMP_MOST): number[] {
  const shown = Math.min(n, most);
  return Array.from({ length: shown }, (_, i) => (n === shown || i < 2 ? i : 1 + Math.round(((i - 1) * (n - 2)) / (shown - 2))));
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t); };

interface Thumb { x: number; y: number; hold: number }

/** `angle`: how far a leaf goes round the spine, rad. `random`: 0..1, as Math.random. */
export function createJump(o: { leaves: readonly JumpLeaf[]; forward: boolean; angle: number; page: Size; bend: number; finger?: JumpOptions['finger']; random?: () => number }): Jump {
  const { leaves, forward, angle, page } = o, n = leaves.length, random = o.random ?? Math.random;
  const between = (a: number, b: number): number => a + (b - a) * random();
  const bend = Number.isFinite(o.bend) ? Math.max(0, Math.min(1.2, o.bend)) : JUMP_BEND.spread;

  // The rhythm: the first goes alone, those between hurry after it, the last one takes its time. Never quite the same.
  const each = EACH * between(0.94, 1.08), span = Math.min(SPAN, APART * (n - 1)) * between(0.94, 1.08), sway = between(0.08, 0.13);
  let clear = 0;
  const starts = leaves.map((leaf, i) => {
    if (i > 0 && leaves[i - 1].hard) clear += AFTER + AFTER_BENT * bend; else if (i > 0 && leaf.hard) clear += BEFORE;
    const u = n === 1 ? 0 : i / (n - 1);
    return clear + span * (u - sway * Math.sin(2 * Math.PI * u));
  });
  const long = leaves.map(leaf => (leaf.hard ? BOARD : each));

  // The thumb moves a little from leaf to leaf, never by a jerk: the leaves would run into each other.
  const given = o.finger && Number.isFinite(o.finger.x) && Number.isFinite(o.finger.y) ? o.finger : null;
  const from = given ?? { x: between(0.65, 1), y: between(0.55, 1) }, hold = between(0.45, 0.85);
  const dx = between(-0.08, 0.08), dy = between(-0.12, 0.12), dh = between(-0.12, 0.12), turn = between(0, 2 * Math.PI);
  const thumbs = leaves.map((_, i): Thumb => { const u = Math.sin(turn + i * 0.45); return { x: Math.max(0.4, Math.min(1, from.x + dx * u)), y: clamp(from.y + dy * u), hold: hold + dh * u }; });

  const meshes = leaves.map((): PaperModel['mesh'] => ({ cols: COLS, rows: ROWS, positions: new Float32Array(COLS * ROWS * 3) }));
  const step = page.width / (COLS - 1);
  function shape(i: number, p: number): void {
    const out = meshes[i].positions, thumb = thumbs[i], stiff = leaves[i].hard;
    // Paper has a thickness: what lies below it on the side it leaves, and on the side it goes to.
    const lift = THICK * (n - 1 - i + (2 * i - n + 1) * smooth(p)) * Math.min(1, 6 * Math.min(p, 1 - p));
    const lag = stiff ? 0 : thumb.hold * bend, mean = 1 / 3 - thumb.y + thumb.y ** 2, swing = stiff ? 0 : LEAN * bend * Math.sin(Math.PI * p);
    for (let r = 0; r < ROWS; r++) {
      // At the thumb's height the paper is held back; the farther from it, the sooner it comes away.
      const y = r / (ROWS - 1), lean = swing * ((y - thumb.y) ** 2 - mean);
      let x = 0, z = 0, k = r * COLS * 3; out[k] = 0; out[k + 1] = y * page.height; out[k + 2] = 0;
      for (let c = 1; c < COLS; c++) {
        // The root leads; what is nearer the thumb comes after it, and what is beyond the thumb follows as it is.
        const s = Math.min(1, (c - 0.5) / (COLS - 1) / thumb.x), turned = smooth((p + lean) * (1 + lag) - lag * s ** 1.4) * angle;
        const a = forward ? turned : angle - turned;
        x += Math.cos(a) * step; z += Math.sin(a) * step; k += 3;
        out[k] = x; out[k + 1] = y * page.height; out[k + 2] = z + lift * Math.min(1, c / 3);
      }
    }
  }

  const jump = {
    total: Math.max(...starts.map((s, i) => s + long[i])),
    flying: [] as Jump['flying'], waiting: 0, landed: -1,
    at(t: number): void {
      const way = starts.map((s, i) => clamp((t - s) / long[i]));
      jump.waiting = way.findIndex((p, i) => p === 0 && (i > 0 || t <= 0)); jump.landed = way.lastIndexOf(1);
      const air = way.map((p, i) => ({ p, i })).filter(({ p }) => p > 0 && p < 1);
      // From above: on the side they leave the first is on top, on the side they go to the last.
      air.sort((a, b) => (a.p < 0.5 ? (b.p < 0.5 ? b.i - a.i : -1) : b.p < 0.5 ? 1 : a.i - b.i));
      jump.flying = air.map(({ p, i }) => { shape(i, p); return { leaf: i, mesh: meshes[i] }; });
    },
  };
  jump.at(0);
  return jump;
}
