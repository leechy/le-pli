// The sheet as an elastic rod in its cross-section: a chain of points from the spine to the free edge, seen from the
// page's bottom edge. The whole sheet is this curve swept along the spine, so in this version it bends the same
// way over the full height of the page.
//
// Solved with position-based dynamics (XPBD, many small substeps): stable with stiff constraints and deterministic.
//
// The finger has no height on a screen; in the section it always rests on the page. How it touches the sheet:
//   above    — it presses one point of the sheet onto the page. Pushed toward the spine, the part between spine and
//              finger has nowhere to go and rises into a hump. The sheet is free to turn about that point, so the
//              part beyond the finger lifts as the hump steepens.
//   slipping — the sheet pushes back harder than the finger's grip holds: the finger slides along it.
//   below    — the sheet has turned right over the finger: the finger is now a bump it lies on. Pushed on toward
//              the spine it carries the sheet over; taken back, it lets the sheet lie down again.
//   edge     — the touch began at the free edge: the finger carries the edge itself.
import type { Size } from '../capture/types';
import { flatGrid, type PaperModel, type ParamSpec, type Pointer, type Section, type Settled } from './model';

const N = 48;            // segments
const ROWS = 57;
const SUBSTEPS = 128;
const SWEEPS = 1;        // constraint passes per substep
const GRAVITY = 9000;    // px/s² at weight 1: slower than life, like a sheet falling through air
const BEND_LENGTH = 540; // px at thickness 1 and weight 1: the length over which a sheet's stiffness can carry its own weight
const MAX_SPEED = 6000;  // px/s: keeps a sudden jump of the finger from throwing the sheet around
const REST_SPEED = 6;    // px/s: slower than this everywhere counts as lying still
const REST_STEPS = 8;    // … for this many steps in a row
const SLIP_SPEED = 2500;  // px/s: the fastest the sheet slides under the finger once friction gives way
const GRIP_SCALE = 50;    // pull or shove (px per pass) that grip 1 holds. A hump shoves with under 10; once it has bent
                          // over the spine it pulls with 40–90, and that is what draws the sheet out from under the finger
const PAGE_FRICTION = 0.35; // paper sliding on the page below
const SMOOTHING = 0.25;   // how much of a point's velocity follows its neighbours each substep: kills ripples

type Contact = 'above' | 'slipping' | 'below' | 'edge';

/** Parameter values for a few kinds of paper. */
export const PAPERS: Record<'newspaper' | 'book' | 'magazine' | 'card', Record<string, number>> = {
  newspaper: { thickness: 0.6, weight: 0.7, grip: 0.5, finger: 14, air: 4, edge: 24 },
  book: { thickness: 1, weight: 1, grip: 0.6, finger: 14, air: 3, edge: 24 },
  magazine: { thickness: 0.8, weight: 1.4, grip: 0.35, finger: 14, air: 3, edge: 24 },
  card: { thickness: 1.8, weight: 2, grip: 0.7, finger: 14, air: 2, edge: 24 },
};

class RodModel implements PaperModel {
  readonly name = 'rod';
  readonly params: ParamSpec[] = [
    { key: 'thickness', label: 'Thickness (stiffness)', min: 0.4, max: 2.5, step: 0.05, value: PAPERS.book.thickness },
    { key: 'weight', label: 'Weight', min: 0.3, max: 3, step: 0.05, value: PAPERS.book.weight },
    { key: 'grip', label: 'Finger grip', min: 0.05, max: 1, step: 0.05, value: PAPERS.book.grip },
    { key: 'finger', label: 'Finger size, px', min: 8, max: 30, step: 1, value: PAPERS.book.finger },
    { key: 'air', label: 'Air drag', min: 0.5, max: 10, step: 0.5, value: PAPERS.book.air },
    { key: 'edge', label: 'Edge zone, px', min: 0, max: 80, step: 2, value: PAPERS.book.edge },
  ];
  readonly mesh = { cols: N + 1, rows: ROWS, positions: new Float32Array((N + 1) * ROWS * 3) };
  readonly section: Section = { points: new Float32Array((N + 1) * 2), finger: null };
  settled: Settled | null = null;

  private sheet: Size = { width: 1, height: 1 };
  private v: Record<string, number> = {};
  private seg = 1;
  // Chain state: positions, previous positions (within a substep) and velocities.
  private x = new Float64Array(N + 1); private z = new Float64Array(N + 1);
  private px = new Float64Array(N + 1); private pz = new Float64Array(N + 1);
  private vx = new Float64Array(N + 1); private vz = new Float64Array(N + 1);
  /** Inverse masses for the current substep: 0 for points the finger carries. */
  private w = new Float64Array(N + 1);
  private bend = new Float64Array(N + 1);

  private moving = false;          // false: at rest, not simulated
  private holder = -1;             // pointer id that drives the finger, -1: none
  private contact: Contact | null = null;
  private fingerX = 0;             // where the finger is now
  private fingerWas = 0;           // … and where it was a step ago
  private held = 0;                // arc length (from the spine) of the point of the sheet under the finger
  private quiet = 0;
  /** Sideways shove the finger needed in the last substep (diagnostics and grip). */
  push = 0;

  reset(sheet: Size, values: Record<string, number>): void {
    this.sheet = sheet; this.v = values; this.seg = sheet.width / N;
    this.moving = false; this.holder = -1; this.contact = null; this.settled = null; this.quiet = 0;
    this.lay(1);
  }

  /** Lays the sheet exactly flat: to the right of the spine (side 1) or turned over to the left (side -1). */
  private lay(side: 1 | -1): void {
    for (let i = 0; i <= N; i++) { this.x[i] = side * i * this.seg; this.z[i] = 0; this.vx[i] = this.vz[i] = 0; }
    this.publish(side);
  }

  step(dt: number, pointers: readonly Pointer[]): void {
    const { width } = this.sheet;
    if (!this.moving) {
      if (pointers.length === 0) { this.settled ??= 'returned'; return; } // a sheet at rest stays as it settled
      this.lay(1); this.settled = null; this.moving = true; this.quiet = 0;
      const p = pointers[0];
      this.holder = p.id; this.fingerX = this.fingerWas = p.x;
      // A touch beside the sheet takes hold of nothing.
      if (p.x < 0 || p.x > width) this.contact = null;
      else if (p.x >= width - this.v.edge) { this.contact = 'edge'; this.held = width; }
      else { this.contact = 'above'; this.held = p.x; }
    }
    const finger = this.holder >= 0 ? pointers.find(q => q.id === this.holder) : undefined;
    if (finger) { this.fingerWas = this.fingerX; this.fingerX = finger.x; }
    else if (this.holder >= 0) { this.holder = -1; this.contact = null; } // let go: from here the sheet moves on its own

    const h = dt / SUBSTEPS;
    for (let s = 1; s <= SUBSTEPS; s++) {
      // The finger travels through the step, it does not jump at its start.
      this.substep(h, this.fingerWas + ((this.fingerX - this.fingerWas) * s) / SUBSTEPS);
    }
    this.fingerWas = this.fingerX;

    // At rest? Only once nothing touches the sheet.
    let fastest = 0;
    for (let i = 1; i <= N; i++) fastest = Math.max(fastest, Math.hypot(this.vx[i], this.vz[i]));
    this.quiet = this.holder < 0 && fastest < REST_SPEED ? this.quiet + 1 : 0;
    if (this.quiet >= REST_STEPS && pointers.length === 0) {
      const side = this.x[N] < 0 ? -1 : 1;
      this.moving = false; this.settled = side < 0 ? 'flipped' : 'returned';
      this.lay(side);
      return;
    }
    this.publish(0);
  }

  private substep(h: number, fx: number): void {
    const { x, z, px, pz, vx, vz, w, seg } = this, v = this.v, width = this.sheet.width;
    const gravity = GRAVITY * v.weight;
    // Bending stiffness of one joint: thickness cubed, on the scale where stiffness and weight balance at BEND_LENGTH.
    const stiffness = (v.thickness ** 3 * BEND_LENGTH ** 3 * GRAVITY) / (seg * seg);
    const compliance = 1 / (stiffness * h * h);
    const drag = Math.max(0, 1 - v.air * h);

    // ---- what the finger holds ----
    // On top, the pad of the finger presses the sheet flat: everything from the finger outwards lies on the page and
    // travels with it. A sheet cannot be pulled away from its spine, so a finger moving outwards slides along it.
    if (this.contact === 'above' || this.contact === 'slipping') {
      if (fx > this.held) this.held = fx;
      if (fx >= width) { this.contact = null; this.holder = -1; } // slid off the free edge
    }
    const onTop = this.contact === 'above' || this.contact === 'slipping';
    // First node under the pad: it and all nodes beyond it are carried by the finger.
    const first = onTop ? Math.min(N, Math.max(1, Math.ceil((this.held - 1e-9) / seg))) : N + 1; // N at the very edge: nothing beyond it
    for (let i = 1; i <= N; i++) w[i] = i >= first ? 0 : 1;
    if (this.contact === 'edge') w[N] = 0; // the edge goes where the finger goes, sideways; see below for its height

    for (let i = 1; i <= N; i++) {
      px[i] = x[i]; pz[i] = z[i];
      if (w[i]) { vz[i] -= gravity * h; x[i] += vx[i] * h; z[i] += vz[i] * h; }
    }
    if (onTop) for (let i = first; i <= N; i++) { x[i] = fx + (i * seg - this.held); z[i] = 0; }
    if (this.contact === 'edge') { x[N] = fx; z[N] += vz[N] * h - gravity * h * h; if (z[N] < 0) z[N] = 0; }

    // A perfectly flat strip squeezed from its ends does not know which way to buckle; real paper is never that flat
    // and the page below is in the way, so it goes up. Give the squeezed part the faintest upward bow.
    const squeezed = (onTop && fx < this.held - 0.01) || (this.contact === 'edge' && fx < width - 0.01);
    if (squeezed) {
      const span = Math.min(first, N);
      for (let i = 1; i < span; i++) { const bow = 0.3 * Math.sin((Math.PI * i) / span); if (z[i] < bow) z[i] = bow; }
    }

    let thrust = 0;
    this.bend.fill(0); // accumulated bending impulses of this substep (XPBD multipliers)
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
      // Bending: every joint wants to be straight. Joints next to the pad feel its flatness: the sheet leaves it level.
      for (let i = 1; i < N; i++) {
        const w0 = i === 1 ? 0 : w[i - 1], w1 = w[i], w2 = w[i + 1];
        if (!w0 && !w1 && !w2) continue;
        const ax = x[i] - x[i - 1], az = z[i] - z[i - 1], bx = x[i + 1] - x[i], bz = z[i + 1] - z[i];
        const aa = ax * ax + az * az, bb = bx * bx + bz * bz;
        if (aa < 1e-12 || bb < 1e-12) continue;
        const angle = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
        const g0x = -az / aa, g0z = ax / aa, g2x = -bz / bb, g2z = bx / bb, g1x = -g0x - g2x, g1z = -g0z - g2z;
        // Compliant constraint: the stiffer the paper, the closer this comes to forcing the joint straight.
        const lambda = (-angle - compliance * this.bend[i]) / (w0 * (g0x * g0x + g0z * g0z) + w1 * (g1x * g1x + g1z * g1z) + w2 * (g2x * g2x + g2z * g2z) + compliance);
        this.bend[i] += lambda;
        if (w0) { x[i - 1] += g0x * lambda; z[i - 1] += g0z * lambda; }
        if (w1) { x[i] += g1x * lambda; z[i] += g1z * lambda; }
        if (w2) { x[i + 1] += g2x * lambda; z[i + 1] += g2z * lambda; }
      }
      // Paper does not stretch. Outwards from the spine, then back, so that both ends are honoured.
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < N; k++) {
        const i = pass === 0 ? k : N - 1 - k, wa = i === 0 ? 0 : w[i], wb = w[i + 1];
        if (!wa && !wb) continue;
        const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], d = Math.hypot(dx, dz) || 1e-9, e = (d - seg) / d / (wa + wb);
        if (wa) { x[i] += dx * e * wa; z[i] += dz * e * wa; }
        if (wb) { x[i + 1] -= dx * e * wb; z[i + 1] -= dz * e * wb; }
        else if (onTop && i + 1 === first) thrust += dx * e; // how hard the hump shoves against the pad
      }
      // A finger under the sheet is a bump on the page.
      if (this.contact === 'below') {
        const r = v.finger;
        for (let i = 1; i <= N; i++) {
          const dx = x[i] - fx, d = Math.hypot(dx, z[i]);
          if (d < r) { if (d < 1e-6) z[i] = r; else { x[i] = fx + (dx * r) / d; z[i] = (Math.max(z[i], 0) * r) / d; } }
        }
      }
      // The page underneath, on both sides of the spine.
      for (let i = 1; i <= N; i++) if (z[i] < 0) z[i] = 0;
    }
    // One last pass for the hard limits, so that what is shown never stretches or dips into the page.
    for (let k = 0; k < N; k++) {
      if (!w[k + 1]) continue;
      const dx = x[k + 1] - x[k], dz = z[k + 1] - z[k], d = Math.hypot(dx, dz) || 1e-9, e = (d - seg) / d;
      x[k + 1] -= dx * e; z[k + 1] -= dz * e;
    }
    for (let i = 1; i <= N; i++) if (z[i] < 0) z[i] = 0;

    for (let i = 1; i <= N; i++) {
      let ux = ((x[i] - px[i]) / h) * drag, uz = ((z[i] - pz[i]) / h) * drag;
      const speed = Math.hypot(ux, uz);
      if (speed > MAX_SPEED) { ux *= MAX_SPEED / speed; uz *= MAX_SPEED / speed; }
      if (z[i] <= 0) {
        if (uz < 0) uz = 0; // lying on the page, a point does not bounce …
        const slow = PAGE_FRICTION * gravity * h; // … and rubs against it
        ux = Math.abs(ux) <= slow ? 0 : ux - Math.sign(ux) * slow;
      }
      vx[i] = ux; vz[i] = uz;
    }
    // Internal damping: neighbouring points drag each other along, so a ripple dies while a sweep of the whole sheet does not.
    let lx = 0, lz = 0;
    for (let i = 1; i <= N; i++) {
      const nx = i < N ? vx[i + 1] : vx[i], nz = i < N ? vz[i + 1] : vz[i], cx = vx[i], cz = vz[i];
      if (w[i]) { vx[i] += SMOOTHING * ((lx + nx) / 2 - cx); vz[i] += SMOOTHING * ((lz + nz) / 2 - cz); }
      lx = cx; lz = cz;
    }

    if (onTop) {
      // Positive: the sheet in front of the pad pulls at it (it wants more paper); negative: it shoves against it.
      this.push = thrust / SWEEPS;
      const limit = v.grip * GRIP_SCALE, excess = Math.abs(this.push) - limit;
      this.contact = 'above';
      if (excess > 0) {
        const slide = Math.min(SLIP_SPEED * h, excess * 0.01);
        if (this.push < 0 && this.held > fx) {
          // Shoved harder than friction holds: the finger slides along the sheet toward the spine; the hump stops growing.
          this.held = Math.max(fx, this.held - slide); this.contact = 'slipping';
        } else if (this.push > 0) {
          // Pulled harder than friction holds: the sheet is drawn out from under the finger, toward the hump.
          this.held += slide; this.contact = 'slipping';
        }
      }
      // The free edge has come out from under the finger (or the finger has reached the spine): nothing is left to
      // press on. The sheet now stands over the finger, and from here on the finger is underneath it.
      if (this.held >= width - 0.5 || fx <= 0) this.contact = 'below';
    }
  }

  /** Copies the chain into the mesh and the section. `flat`: 1 or -1 writes the exact flat grid instead. */
  private publish(flat: 0 | 1 | -1): void {
    const { positions } = this.mesh, cols = N + 1, pts = this.section.points;
    if (flat) {
      flatGrid(positions, cols, ROWS, this.sheet);
      if (flat < 0) for (let i = 0; i < positions.length; i += 3) positions[i] = -positions[i];
    } else {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        positions[i] = this.x[c]; positions[i + 1] = (r * this.sheet.height) / (ROWS - 1); positions[i + 2] = this.z[c];
      }
    }
    for (let c = 0; c < cols; c++) { pts[c * 2] = this.x[c]; pts[c * 2 + 1] = this.z[c]; }
    this.section.finger = this.contact && this.holder >= 0 ? { x: this.fingerX, radius: this.v.finger, contact: this.contact } : null;
  }
}

export function createRodModel(): PaperModel { return new RodModel(); }
