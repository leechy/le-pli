// A hard sheet (a book's cover, a board page): it never bends, it only turns about the spine.
// The finger carries the point it took: the edge's shadow on the page stays under the finger. Let go, the board
// keeps its spin and falls to whichever side its weight is on, and comes to rest with a small bounce.
import type { Size } from '../capture/types';
import { flatGrid, type PaperModel, type ParamSpec, type Pose, type Pointer, type Section, type Settled } from './model';

const COLS = 25, ROWS = 33;
const MIN_REACH = 20;      // a touch at the spine still turns the board, as if taken this far from it
const FOLLOW_TIME = 0.03;  // s: how closely the board keeps up with the finger
const SPIN_TIME = 0.05;    // s: the spin it leaves with is the finger's over about this long
const SENT = 5;            // rad/s: a board sent to a side turns this fast
const REST_SPIN = 0.4;     // rad/s: slower than this at the page, it stays down

class BoardModel implements PaperModel {
  readonly name = 'board';
  readonly params: ParamSpec[] = [
    { key: 'fall', label: 'Falls with, rad/s² (weight over size)', min: 5, max: 150, step: 5, value: 45 },
    { key: 'air', label: 'Air slows the spin by, 1/s', min: 0, max: 5, step: 0.1, value: 1 },
    { key: 'bounce', label: 'Bounces off the page by (0: lands dead)', min: 0, max: 0.6, step: 0.05, value: 0.15 },
  ];
  readonly mesh = { cols: COLS, rows: ROWS, positions: new Float32Array(COLS * ROWS * 3) };
  /** Seen from the page's bottom edge a board is one straight line from the spine. No finger: it has no height of its own here. */
  readonly section: Section = { points: new Float32Array(4), finger: null };
  settled: Settled | null = null;
  private sheet: Size = { width: 600, height: 800 };
  private v: Record<string, number> = {};
  private angle = 0;   // 0: lying on the right, π: lying on the left
  private spin = 0;
  private turned = false; // it started on the other half
  private open = Math.PI; // the angle the other half of the book stands at
  private held: { id: number; reach: number } | null = null;

  reset(sheet: Size, values: Record<string, number>, pose: Pose = {}): void {
    this.sheet = sheet; this.v = values;
    this.open = pose.opening ?? Math.PI; this.turned = !!pose.turned; this.sent = null;
    this.angle = pose.turned ? this.open : 0; this.spin = 0; this.held = null; this.settled = null;
    if (pose.turned) this.publish(); else { flatGrid(this.mesh.positions, COLS, ROWS, sheet); this.section.points.set([0, 0, sheet.width, 0]); }
  }

  /** Sent to a side at a steady pace, no weight in it. */
  private sent: Settled | null = null;
  land(): Settled {
    this.held = null;
    return (this.sent = this.settled ?? (this.angle + this.spin * 0.1 > this.open / 2 ? 'flipped' : 'returned'));
  }

  step(dt: number, pointers: readonly Pointer[]): void {
    if (pointers.length) this.sent = null; // caught again
    if (this.sent) {
      if (this.settled) return;
      const to = this.sent === 'flipped' ? this.open : 0, left = to - this.angle;
      this.angle += Math.sign(left) * Math.min(Math.abs(left), SENT * dt);
      if (this.angle === to) this.settled = this.sent;
      this.publish(); return;
    }
    const finger = this.held ? pointers.find(p => p.id === this.held!.id) : pointers[0];
    if (finger) {
      // The reach is fixed at the first touch: farther out, the same travel turns the board less.
      this.held ??= { id: finger.id, reach: this.turned ? this.sheet.width : Math.max(MIN_REACH, Math.min(this.sheet.width, finger.x)) };
      // (With the other half raised, the finger has brought the board all the way there when it is at the spine.)
      const turn = Math.acos(Math.max(-1, Math.min(1, finger.x / this.held.reach)));
      const wanted = this.open < Math.PI ? Math.min(this.open, (turn * this.open) / (Math.PI / 2)) : turn;
      const before = this.angle;
      this.angle += (wanted - this.angle) * (1 - Math.exp(-dt / FOLLOW_TIME));
      this.spin += ((this.angle - before) / dt - this.spin) * (1 - Math.exp(-dt / SPIN_TIME));
      this.settled = null;
    } else {
      this.held = null;
      if (this.settled) return;
      this.spin += (-this.v.fall * Math.cos((this.angle * Math.PI * (this.turned ? 0.5 / 0.7 : 1)) / this.open) - this.v.air * this.spin) * dt;
      this.angle += this.spin * dt;
      for (const [side, down] of [[0, -1], [this.open, 1]] as const) {
        if ((this.angle - side) * down < 0) continue;
        this.angle = side; this.spin = -this.spin * this.v.bounce;
        if (Math.abs(this.spin) < REST_SPIN) { this.spin = 0; this.settled = side === 0 ? 'returned' : 'flipped'; }
      }
    }
    this.publish();
  }

  private publish(): void {
    const p = this.mesh.positions, { width, height } = this.sheet;
    // Exact at rest: flat means z = 0 and x on the grid, on either side.
    const c = this.settled === 'returned' ? 1 : this.settled === 'flipped' ? Math.cos(this.open) : Math.cos(this.angle);
    const s = this.settled === 'returned' ? 0 : this.settled === 'flipped' ? (this.open < Math.PI ? Math.sin(this.open) : 0) : Math.sin(this.angle);
    this.section.points.set([0, 0, width * c, width * s]);
    for (let r = 0; r < ROWS; r++) for (let col = 0; col < COLS; col++) {
      const i = (r * COLS + col) * 3, u = (col * width) / (COLS - 1);
      p[i] = u * c; p[i + 1] = (r * height) / (ROWS - 1); p[i + 2] = u * s;
    }
  }
}

export function createBoardModel(): PaperModel { return new BoardModel(); }
