// Baseline model: the sheet beyond a straight fold line is wound onto a cylinder. One finger only.
// It exists to get the stand's record / replay / rate loop going; physical accuracy is not a goal here.
//
// Wherever the finger lands, it drives the point of the page's right edge at the finger's height: that point moves by
// as much as the finger does. A fold line cannot express "pinched in the middle" — winding everything beyond the
// finger would throw half the page over at the first movement — so a mid-page touch pushes the edge instead.
import type { Size } from '../capture/types';
import { flatGrid, type PaperModel, type ParamSpec, type Pointer, type Settled } from './model';

const COLS = 41, ROWS = 57;

class CurlModel implements PaperModel {
  readonly name = 'curl';
  readonly params: ParamSpec[] = [
    { key: 'radius', label: 'Curl radius, px', min: 5, max: 200, step: 1, value: 40 },
    { key: 'stiffness', label: 'Spring stiffness', min: 10, max: 400, step: 1, value: 120 },
    { key: 'damping', label: 'Spring damping', min: 1, max: 60, step: 0.5, value: 18 },
    { key: 'flipSpeed', label: 'Flip speed, sheets/s', min: 0.1, max: 5, step: 0.1, value: 1.2 },
  ];
  readonly mesh = { cols: COLS, rows: ROWS, positions: new Float32Array(COLS * ROWS * 3) };
  settled: Settled | null = null;

  private sheet: Size = { width: 1, height: 1 };
  private v: Record<string, number> = {};
  private state: 'rest' | 'held' | 'free' = 'rest';
  private holder = -1;
  /** Driven material point: on the right edge, at the height where the finger first touched. */
  private gx = 0; private gy = 0;
  /** Where the finger first touched. */
  private ox = 0; private oy = 0;
  /** Where that point is now. */
  private px = 0; private py = 0;
  private vx = 0; private vy = 0;
  private tx = 0; private ty = 0;
  private goal: Settled = 'returned';

  reset(sheet: Size, values: Record<string, number>): void {
    this.sheet = sheet; this.v = values;
    this.state = 'rest'; this.holder = -1; this.settled = null;
    this.vx = this.vy = 0;
    flatGrid(this.mesh.positions, COLS, ROWS, sheet);
  }

  step(dt: number, pointers: readonly Pointer[]): void {
    const { width, height } = this.sheet;
    if (this.state === 'rest') {
      if (pointers.length === 0) { this.settled ??= 'returned'; return; } // a sheet at rest stays as it settled
      const p = pointers[0];
      this.state = 'held'; this.holder = p.id; this.settled = null;
      this.ox = p.x; this.oy = p.y;
      this.gx = this.px = width; this.gy = this.py = Math.min(Math.max(p.y, 0), height);
      this.vx = this.vy = 0;
    }
    if (this.state === 'held') {
      const p = pointers.find(q => q.id === this.holder);
      if (p) {
        const before = { x: this.px, y: this.py };
        this.px = this.gx + (p.x - this.ox); this.py = this.gy + (p.y - this.oy); this.clamp();
        // Smoothed finger velocity (time constant about five steps), used to decide the outcome on release.
        this.vx += 0.2 * ((this.px - before.x) / dt - this.vx); this.vy += 0.2 * ((this.py - before.y) / dt - this.vy);
      } else {
        this.state = 'free';
        // Turn the page when the edge has been carried well to the left, or was flicked leftwards. A tap does neither.
        const flip = this.gx - this.px > 0.35 * width || -this.vx > this.v.flipSpeed * width;
        this.goal = flip ? 'flipped' : 'returned';
        this.tx = flip ? -this.gx : this.gx; this.ty = this.gy; // flipped: the grabbed point mirrored about the spine
      }
    }
    if (this.state === 'free') {
      // Damped spring toward the goal, semi-implicit Euler.
      this.vx += (this.v.stiffness * (this.tx - this.px) - this.v.damping * this.vx) * dt;
      this.vy += (this.v.stiffness * (this.ty - this.py) - this.v.damping * this.vy) * dt;
      this.px += this.vx * dt; this.py += this.vy * dt; this.clamp();
      if (Math.hypot(this.tx - this.px, this.ty - this.py) < 0.5 && Math.hypot(this.vx, this.vy) < 1 && pointers.length === 0) {
        this.px = this.tx; this.py = this.ty; this.vx = this.vy = 0;
        this.state = 'rest'; this.holder = -1; this.settled = this.goal;
      }
    }
    this.shape();
  }

  /** Paper does not stretch: the grabbed point can never get farther from either end of the spine than it was. */
  private clamp(): void {
    const h = this.sheet.height, r0 = Math.hypot(this.gx, this.gy), r1 = Math.hypot(this.gx, this.gy - h);
    for (let i = 0; i < 8; i++) {
      let d = Math.hypot(this.px, this.py);
      if (d > r0) { this.px *= r0 / d; this.py *= r0 / d; }
      d = Math.hypot(this.px, this.py - h);
      if (d > r1) { this.px *= r1 / d; this.py = h + ((this.py - h) * r1) / d; }
    }
  }

  private shape(): void {
    const { positions } = this.mesh, { width, height } = this.sheet, R = this.v.radius;
    const L = Math.hypot(this.gx - this.px, this.gy - this.py);
    if (L < 1e-6 || (this.state === 'rest' && this.settled === 'returned')) { flatGrid(positions, COLS, ROWS, this.sheet); return; }
    // Fold line: { x : x·n = s }; the part with x·n > s is lifted and wound back over the rest.
    const nx = (this.gx - this.px) / L, ny = (this.gy - this.py) / L, half = Math.PI * R;
    // Distance d of the grabbed point past the line such that it lands exactly where the finger is: f(d) = d − L.
    let d: number;
    if (L > half) d = (L + half) / 2;
    else { let lo = 0, hi = half; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (mid - R * Math.sin(mid / R) < L) lo = mid; else hi = mid; } d = (lo + hi) / 2; }
    // The spine stays flat: the line may not pass beyond either of its ends.
    const s = Math.max(this.gx * nx + this.gy * ny - d, 0, height * ny);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = (r * COLS + c) * 3, x = (c * width) / (COLS - 1), y = (r * height) / (ROWS - 1), past = x * nx + y * ny - s;
      if (c === 0 || past <= 0) { positions[i] = x; positions[i + 1] = y; positions[i + 2] = 0; continue; }
      // On the cylinder for the first half turn, then flat again, upside down, 2R above the page.
      const along = past <= half ? R * Math.sin(past / R) : half - past, lift = past <= half ? R * (1 - Math.cos(past / R)) : 2 * R;
      positions[i] = x + (along - past) * nx; positions[i + 1] = y + (along - past) * ny; positions[i + 2] = lift;
    }
  }
}

export function createCurlModel(): PaperModel { return new CurlModel(); }
