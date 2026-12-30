// The sheet as an elastic rod in its cross-section: a chain of points from the spine to the free edge, seen from the
// page's bottom edge. Across the page the sheet is a cone through this curve: see below, and cone.ts.
//
// Solved with position-based dynamics (XPBD) in many small substeps: stable with stiff constraints and deterministic.
//
// The finger has no height on a screen, and it cannot be lifted without ending the gesture. What a hand does to a
// real page is therefore played out by the model in two acts:
//   above    — the finger has the sheet by one point, and the sheet sticks to it. A hand turning a page does not
//              drag its finger along the paper: it rises as it goes, slowly at first and then faster, and takes the
//              sheet up with it. So does the model's finger. The sheet runs through that point in one smooth curve;
//              what is between spine and finger has too little room and bows up, what is beyond hangs down to the
//              page. All the while the sheet slides out from under the finger, a little for every bit of travel.
//   slipping — once the arch has come far enough over the finger, or its edge has slid out, the sheet comes off the finger: it springs free, and the finger comes up under it.
//   below    — from here on the finger is a support under the sheet, at its full height at once: moved on toward
//              the spine it lifts the page ever steeper; taken back, it lets the page down again.
//   carried — at the spine a support is no longer enough: the page would tip off it and fall over on its own. The hand
//             has the page there, and keeps it until the finger is lifted: over the spine, down onto the other side,
//             or back again. Paper that is bent up behind it slides out through the hand.
//   caught — a touch that comes down while the sheet is in the air catches it by its free edge, wherever on the page
//            the finger is. Nothing jumps when it is caught: the edge starts from where it is, and as the finger
//            goes on comes to be under it, on a path that is highest over the spine.
//
// The finger's height is a function of where it is along the way, and the way is one: up on the page's own side, down
// on the other. It does not depend on the time, so a hand that goes back goes back the same way.
//   edge  — a touch that begins at the free edge takes hold of the edge itself. The edge goes wherever the finger goes,
//           up the same path; the sheet between spine and finger hangs, sags and curls over as paper does.
//
// Across the page the sheet is not the chain swept straight along the spine, but a cone through it (cone.ts): the
// chain is the sheet's section along the line where it was taken, and the fold tilts with the direction of the
// finger — the ruling under the finger is square to the way the finger goes. Only the way toward the spine pushes
// the page; the way up or down tilts the fold. Straight toward the spine there is no cone at all.
//
// A touch at the free edge is one of two things, and its first steps tell which: mostly toward the spine, the hand
// has the edge and turns the page by it (edge, above); at an angle, it presses a corner and pulls — a push from that
// point, so the corner slips out from under the finger and comes to lie on it.
import type { Size } from '../capture/types';
import { buildFan, createFan, fanPoint } from './cone';
import { flatGrid, type PaperModel, type ParamSpec, type Pointer, type Pose, type Section, type Settled } from './model';

const WIDTH = 600;          // the model's own page width: every length below is in these units, whatever the real sheet's size
const N = 48;               // segments
const ROWS = 57;
const SUBSTEPS = 128;       // per 1/120 s step; bending and inextensibility only agree with each other in small steps
const GRAVITY = 9000;       // px/s² at weight 1: slower than life, like a sheet falling through air
const BEND_LENGTH = 380;    // px at thickness 1 and weight 1: the length over which stiffness can carry the sheet's weight
const MAX_SPEED = 6000;     // px/s: keeps a sudden jump of the finger from throwing the sheet around
const REST_SPEED = 6;       // px/s: slower than this everywhere counts as lying still
const REST_STEPS = 8;       // … for this many steps in a row
const DISTANCE_PASSES = 6;  // inextensibility passes per substep, alternating outwards and inwards
const PAGE_FRICTION = 0.35; // paper sliding on the page below
const SMOOTHING = 0.25;     // how much of a point's velocity follows its neighbours each substep: kills ripples
const GUTTER_LEAN = 0.36;   // tan 20°: how far from upright the gutter keeps a page that is held down
const MIN_RADIUS = 45;      // px at thickness 1, growing with its square root: paper will not bend tighter than this
const MAX_SWEEP = 1.7;      // rad (about 100°): how far along its length a sheet can turn away from the way it leaves the spine
const EDGE_PEAK = 0.3;       // of the page width: how far the finger has come when a held edge is at its highest
const EDGE_TURN = 0.5;       // of the page width: how far the finger has come when a held edge has been turned right over
const EDGE_FALL = 0.55;      // of the page width from the spine: from here on a held edge is let down, over the spine and on
const RISE_BEND = 0.2;       // … a finger on the page rises freely up to here; from here on it levels off, to be
const RISE_TOP = -0.3;       // … at its highest here, on the other side already
const RISE_LEAST = 0.54;     // of the lift: how high that is at the least, wherever the page was taken
const LAND = -0.85;          // of the page width: here the hand has laid the page on the other side
const WOUND = 4.1;            // rad: a sheet whose direction turns more than this along its length is winding up into a loop …
const UNCURL = 200;           // … and gets up to this many times stiffer for as long as it does: it is in its own way
const TIP = 4000;            // px/s² at the free edge of an upright page: the binding never lets a page balance on its spine
const SWEEP_RATE = 5;        // rad/s: the fastest a page sent across the spine is swept round it
const SWEEP_MIN = 1.5;       // rad/s: … and the slowest: a page let go at the spine always goes over
const SWEEP_GAIN = 4;        // rad/s²: how gently the follow-through picks up speed toward the end
const BRISK = 1.8;            // with the other half of the book raised, it all goes this much faster: the way is shorter
const CATCH_UP = 6;          // 1/s: a part of the sheet that lags behind the follow-through closes the gap this fast
const RELEASE_SPREAD = 1.2;  // let go, no point turns about the spine faster than this many times the sheet's pace
const SPEED_TIME = 0.05;     // s: the sheet's turning speed is followed over about this long
const DIRECTION = 12;        // how far the finger has to go (toward the spine, for the fold's tilt) before its direction means anything
const TOWARD = 40;           // … and how much further toward the spine for it to count in full
const TILT_TIME = 0.1;       // s: how quickly the fold's tilt follows the finger's direction
const FLAT = 1e-7;           // a cone flatter than this (its apex further than 1 / FLAT) is drawn as none
const STOOD_TIME = 0.05;     // s: let go before it stands, the page loses the rest of its cone this quickly
const APEX_ROOM = 40;        // how far beyond the page's top or bottom edge the cone's apex stays, at the least
const SPINE_ZONE = 90;      // px: near the spine the support leans in, so that a page pushed to the spine goes over

type Contact = 'above' | 'slipping' | 'below' | 'carried' | 'edge' | 'caught';
const CARRY_EASE = 0.12;    // s: the sheet comes into the hand that starts to carry it over this long
const CARRY_SPEED = 2400;   // px/s: the hand that carries the page follows a flicking finger no faster than this
const RAISE_FROM = 0.32;    // of the page width: with the other half raised, a page taken further in is carried up to it from here on
const STANDING_PACE = 0.6;  // … and this much slower where it stands the page up: it has the page's length to go meanwhile
const CARRY_SLACK = 1.6;    // the paper between spine and hand slides out until there is no more than this many times the way there
const CATCH_TOP = 0.75;     // of the page width: how high a caught edge goes over the spine …
const CATCH_END = 0.2;      // … and how high it still is at either end of its way
const CATCH_BLEND = 0.25;   // of the page width: over about this much travel a caught edge comes onto that path

/** Parameter values for a few kinds of paper. */
export const PAPERS: Record<'newspaper' | 'book' | 'magazine' | 'card', Record<string, number>> = {
  newspaper: { thickness: 0.22, weight: 0.3, slip: 80, slide: 25, lift: 65, gutter: 0, edgeLift: 45, binding: 1, grip: 1, cone: 0, follow: 1, peel: 90, drag: 30, rise: 160, finger: 56, glide: 180, air: 3, edge: 48 },
  // The default: a good firm page.
  book: { thickness: 0.6, weight: 0.6, slip: 80, slide: 25, lift: 65, gutter: 0, edgeLift: 45, binding: 1, grip: 1, cone: 0, follow: 1, peel: 90, drag: 30, rise: 160, finger: 56, glide: 180, air: 2, edge: 48 },
  magazine: { thickness: 0.26, weight: 0.4, slip: 80, slide: 25, lift: 65, gutter: 0, edgeLift: 45, binding: 1, grip: 1, cone: 0, follow: 1, peel: 90, drag: 30, rise: 160, finger: 56, glide: 180, air: 3, edge: 48 },
  // Too stiff to be bent far: it comes off the finger early, straightens and goes over the spine almost flat.
  card: { thickness: 1, weight: 0.9, slip: 40, slide: 25, lift: 65, gutter: 0, edgeLift: 45, binding: 1, grip: 1, cone: 0, follow: 1, peel: 90, drag: 30, rise: 160, finger: 56, glide: 180, air: 6, edge: 48 },
};

class RodModel implements PaperModel {
  readonly name = 'rod';
  readonly params: ParamSpec[] = [
    { key: 'thickness', label: 'Thickness (stiffness)', min: 0.1, max: 1.2, step: 0.01, value: PAPERS.book.thickness },
    { key: 'weight', label: 'Weight', min: 0.1, max: 1.2, step: 0.01, value: PAPERS.book.weight },
    { key: 'slip', label: 'Slips off when the hump is over the finger by, °', min: 40, max: 150, step: 5, value: PAPERS.book.slip },
    { key: 'slide', label: 'Slides out from under the finger, % of its travel', min: 0, max: 60, step: 1, value: PAPERS.book.slide },
    { key: 'lift', label: 'Finger rises as it goes, % of page width over a full sweep', min: 0, max: 120, step: 5, value: PAPERS.book.lift },
    { key: 'edgeLift', label: 'Holding the edge: the finger rises to, % of page width', min: 0, max: 90, step: 5, value: PAPERS.book.edgeLift },
    { key: 'binding', label: 'Holding the edge: the binding keeps the page flat at the spine (0 off)', min: 0, max: 3, step: 0.1, value: PAPERS.book.binding },
    { key: 'grip', label: 'Holding the edge: the hand turns the edge over as it goes (0 off)', min: 0, max: 3, step: 0.1, value: PAPERS.book.grip },
    { key: 'peel', label: 'Taken by the edge and pulled at more than this angle, °, the sheet slips off (90: always held)', min: 0, max: 90, step: 1, value: PAPERS.book.peel },
    { key: 'follow', label: 'The fold tilts with the direction of the finger (0 off)', min: 0, max: 2, step: 0.1, value: PAPERS.book.follow },
    { key: 'drag', label: 'Along the spine the finger carries the paper this far, then slides over it', min: 0, max: 200, step: 5, value: PAPERS.book.drag },
    { key: 'cone', label: 'Cone by hand: + apex below the page, - above (0 none)', min: -4, max: 4, step: 0.1, value: PAPERS.book.cone },
    { key: 'gutter', label: 'Gutter stop: under a finger the page cannot lean past upright (1 on, 0 off)', min: 0, max: 1, step: 1, value: PAPERS.book.gutter },
    { key: 'rise', label: 'Finger comes up under the sheet in, ms', min: 40, max: 800, step: 10, value: PAPERS.book.rise },
    { key: 'finger', label: 'Finger height (in page units: the page is 600 wide)', min: 20, max: 120, step: 2, value: PAPERS.book.finger },
    { key: 'glide', label: 'Bent up between spine and hand, the paper slides out through the hand in about, ms (less friction: faster)', min: 40, max: 1000, step: 20, value: PAPERS.book.glide },
    { key: 'air', label: 'Air drag', min: 0.5, max: 10, step: 0.5, value: PAPERS.book.air },
    { key: 'edge', label: 'Edge zone: a touch this near the edge takes hold of it, px', min: 0, max: 160, step: 4, value: PAPERS.book.edge },
  ];
  readonly mesh = { cols: N + 1, rows: ROWS, positions: new Float32Array((N + 1) * ROWS * 3) };
  readonly section: Section = { points: new Float32Array((N + 1) * 2), finger: null };
  settled: Settled | null = null;

  private real: Size = { width: 1, height: 1 };   // the sheet as it is on screen
  private sheet: Size = { width: WIDTH, height: 1 }; // the sheet the model works on: always WIDTH wide
  private k = 1;                                   // real units per model unit
  private v: Record<string, number> = {};
  private seg = 1;
  // Chain state: positions, positions at the start of the substep, velocities, and per-substep helpers.
  private x = new Float64Array(N + 1); private z = new Float64Array(N + 1);
  private px = new Float64Array(N + 1); private pz = new Float64Array(N + 1);
  private vx = new Float64Array(N + 1); private vz = new Float64Array(N + 1);
  /** Inverse masses for the current substep: 0 for points the finger carries. */
  private w = new Float64Array(N + 1);

  private moving = false;   // false: at rest, not simulated
  private holder = -1;      // pointer id that drives the finger, -1: none
  private contact: Contact | null = null;
  private fingerX = 0;      // where the finger is now …
  private fingerWas = 0;    // … and where it was a step ago
  private held = 0;         // arc length (from the spine) of the point of the sheet under the finger
  private rise = 0;         // seconds since the finger went under the sheet
  private last = 0;         // where the finger was a substep ago
  private grab = 0;         // the farthest from the spine the finger has been: its rise is counted from there
  private fingerZ = 0;      // how high the finger is now
  private quiet = 0;
  // The cone (see cone.ts). Where the sheet was taken; the curvature the finger's direction asks for, smoothed; the
  // curvature in force (1 / (apex − base line), negative: apex above; 0: no cone); and the fan itself.
  private takenX = 0; private takenY = 0; private tilt = 0; private curvature = 0;
  /** How far the page has been stood up against the raised half, 0..1: there it is flat, whatever way it came. */
  private stood = 0;
  /** How far along the spine the finger has carried the paper under it (it slides over the rest); where it was. */
  private drag = 0; private fingerYWas = 0;
  private readonly fan = createFan(N);
  private readonly spot = new Float64Array(3);
  private over = false;     // let go of at the spine, from underneath: the page is on its way across
  private swept = 0;        // rad: how far round the spine the hand's follow-through has come
  private sweepRate = SWEEP_MIN; // rad/s: … and how fast: as fast as the hand was turning the page, within limits
  private turn = 0; private turning = 0; // the sheet's middle: its angle about the spine, and how fast it changes (rad/s)
  private pulled = false;   // taken at the edge and pulled at an angle: a corner being peeled, not a page being pushed
  private waiting = -1;     // a pointer at the edge whose direction is not known yet: held or pulled?
  private ignored = -1;     // a pointer that has hold of nothing: the sheet stays at rest while it is down
  private side: 1 | -1 = 1; // which side of the spine the sheet lies on while at rest
  // The other half of the book: the angle it stands at (π: flat open, as a spread is), and its direction from the spine.
  private open = Math.PI; private ox = -1; private oz = 0;
  private uncurl = 1;       // how many times stiffer the sheet is now, wound up as it is
  private down = false;     // let go of to lie down on the page it came from, not on its own weight only
  private turned = false;   // it started on the other half: a shorter way than half brings it back
  // Caught in the air: where the edge and the finger were then.
  private fresh = false; private catchStart = false; // it still stands where it started; it was caught there
  private catchX = 0; private catchZ = 0; private catchF = 0;
  private catchWay = 0;     // the farthest the finger has gone from there
  // Carried: where the point the hand took was then, and how long ago (s).
  private carryX = 0; private carryZ = 0; private carryT = 0;
  private carryH = 0;       // how much paper there was up to it when it took the page
  private carryF = 0;       // where along the way that hand is: at the finger, unless the finger was too quick for it

  reset(sheet: Size, values: Record<string, number>, pose: Pose = {}): void {
    // Paper is paper at any size on screen: the model always works on a page WIDTH wide and scales what it shows.
    this.real = sheet; this.k = sheet.width / WIDTH; this.sheet = { width: WIDTH, height: sheet.height };
    // A value that is not given is the default: a missing one would turn the whole sheet into NaN.
    this.v = { ...Object.fromEntries(this.params.map(p => [p.key, p.value])), ...values }; this.seg = WIDTH / N;
    this.moving = false; this.holder = -1; this.contact = null; this.settled = null; this.quiet = 0; this.ignored = -1; this.waiting = -1; this.side = 1;
    this.takenX = WIDTH / 2; this.takenY = sheet.height / this.k / 2; this.tilt = 0; this.curvature = 0; this.drag = 0; this.stood = 0;
    this.turn = 0; this.turning = 0; this.sweepRate = SWEEP_MIN;
    this.open = pose.opening ?? Math.PI; this.ox = this.open < Math.PI ? Math.cos(this.open) : -1; this.oz = this.open < Math.PI ? Math.sin(this.open) : 0;
    this.turned = !!pose.turned; this.grab = 0; this.over = false; this.down = false; this.swept = 0;
    this.lay(pose.turned ? -1 : 1);
    // Turned already, it is taken off the other half by the first finger, as a page caught in the air is.
    if (pose.turned) { this.side = -1; this.moving = true; this.turn = this.open; }
    this.fresh = !!pose.turned; this.catchStart = false;
  }

  /** Lays the sheet exactly flat: to the right of the spine (side 1) or turned over to the left (side -1). */
  private lay(side: 1 | -1): void {
    this.x[0] = 0; this.z[0] = 0;
    for (let i = 1; i <= N; i++) { this.x[i] = side > 0 ? i * this.seg : this.ox * i * this.seg; this.z[i] = side > 0 ? 0 : this.oz * i * this.seg; this.vx[i] = this.vz[i] = 0; }
    this.publish(side);
  }

  step(dt: number, touches: readonly Pointer[]): void {
    const { width } = this.sheet, k = this.k;
    const pointers = k === 1 ? touches : touches.map(t => ({ id: t.id, x: t.x / k, y: t.y / k }));
    if (!this.moving) {
      if (pointers.length === 0) { this.ignored = this.waiting = -1; this.settled ??= this.side < 0 ? 'flipped' : 'returned'; return; } // a sheet at rest stays as it settled
      const p = pointers[0];
      // A touch that took hold of nothing, or that was still down when the sheet came to rest, does not grab it by
      // wandering about; and a sheet at rest costs nothing while it lasts.
      if (p.id === this.ignored) return;
      // The touch that was waiting at the edge has gone, and another that was down all along is first now: it does
      // not take the sheet by having been there.
      if (this.waiting !== -1 && p.id !== this.waiting) { this.waiting = -1; this.ignored = p.id; return; }
      let held = false; this.pulled = false;
      if (this.waiting === p.id) {
        // Taken at the edge, and now it shows which way the finger goes. Mostly toward the spine: the hand has the
        // edge and will turn the page by it. At an angle: it presses the corner and pulls, and the sheet will slip
        // out from under it. Decided once; the gesture does not change its mind.
        const dx = p.x - this.takenX, dy = p.y - this.takenY;
        if (dx * dx + dy * dy < DIRECTION * DIRECTION) return;
        held = dx < 0 && Math.abs(dy) < Math.tan((this.v.peel * Math.PI) / 180) * -dx; this.pulled = !held;
      } else {
        // (A touch beside the sheet, or right at the spine where there is no page to push, takes hold of nothing.)
        if (p.x <= this.seg * 2 || p.x > width) { this.ignored = p.id; this.settled = null; return; }
        // (The line the chain is the section along lies on the page, wherever above or below it the finger came down.)
        this.takenX = p.x; this.takenY = Math.min(this.real.height / k, Math.max(0, p.y));
        // The edge zone is the one length that is the finger's, not the page's: it is in real pixels.
        const atEdge = p.x >= width - this.v.edge / k;
        // At the edge the sheet waits, flat, until the finger has gone far enough to show its direction.
        if (atEdge && this.v.peel < 90) { this.waiting = p.id; this.settled = null; return; }
        held = atEdge;
      }
      this.waiting = -1;
      this.lay(1); this.side = 1; this.settled = null; this.moving = true; this.quiet = 0; this.over = false;
      // The sheet is taken where it was touched; the way the finger has gone since is this step's travel.
      this.holder = p.id; this.fingerX = this.fingerWas = this.last = this.grab = this.takenX; this.rise = 0; this.fingerZ = 0;
      this.tilt = 0; this.held = this.takenX; this.contact = held ? 'edge' : 'above'; this.drag = 0; this.fingerYWas = p.y; this.turn = 0; this.turning = 0;
    }
    const finger = this.holder >= 0 ? pointers.find(q => q.id === this.holder) : undefined;
    if (finger) {
      this.fingerWas = this.fingerX; this.fingerX = finger.x; // only the way toward the spine pushes the page …
      // … the way up or down tilts the fold. The sheet turns about the cone's apex, so the ruling under the finger
      // is square to the way the finger goes: that says where on the spine line the apex is. It follows the
      // finger's direction smoothly, so that an unsteady hand makes the fold wander, not jerk.
      // Along the spine the paper is held by the binding: the finger carries it a little, harder and harder, and then
      // slides over it. Back the other way the paper comes back with the finger at once.
      const along = finger.y - this.fingerYWas, pull = Math.max(0, this.v.drag);
      this.fingerYWas = finger.y;
      const further = this.drag === 0 || Math.sign(along) === Math.sign(this.drag);
      const carried = further ? Math.max(0, 1 - Math.abs(this.drag) / Math.max(pull, 1e-9)) : 1;
      this.drag = Math.max(-pull, Math.min(pull, this.drag + along * carried));
      const dx = finger.x - this.takenX, dy = this.drag;
      // (And it counts only as far as the finger has really gone toward the spine: a hand that drags down, a unit or
      // two sideways with it, has no fold to tilt.)
      const toward = this.contact === 'caught' ? 0 : Math.min(1, Math.max(0, (-dx - DIRECTION) / TOWARD));
      const wanted = toward > 0 ? ((this.v.follow * dy) / (this.takenX * dx)) * toward : 0;
      this.tilt += (wanted - this.tilt) * (1 - Math.exp(-dt / TILT_TIME));
    }
    else if (this.holder >= 0) this.letGo();
    // A finger that comes down while the sheet is in the air catches it.
    if (this.holder < 0 && pointers.length && pointers[0].id !== this.ignored) this.catch(pointers[0]);

    {
      // The apex stays outside the page, a little beyond its top or its bottom edge. (Let go of, the sheet keeps the
      // cone it had until it lies still.)
      const high = this.real.height / k;
      // Against the raised half it has to come out flat by the time the hand lets go: it straightens as it is stood up.
      if (this.open < Math.PI && (this.contact === 'carried' || (this.holder < 0 && this.over))) {
        const t = this.contact === 'carried' ? Math.max(0, Math.min(1, 1 - this.carryF / (RAISE_FROM * this.sheet.width))) : 1, e = t * t * (3 - 2 * t);
        this.stood += (e - this.stood) * (this.contact === 'carried' ? 1 : 1 - Math.exp(-dt / STOOD_TIME));
      }
      const c = (1 - this.stood) * Math.max(-1 / (this.takenY + APEX_ROOM), Math.min(1 / (high - this.takenY + APEX_ROOM), this.v.cone / 1000 + this.tilt));
      // A tilt that is dying away never quite gets to nothing; an apex ten million units off is no cone, and further
      // out the arithmetic of the fan gives way. Below that it is the straight roll.
      this.curvature = Math.abs(c) < FLAT ? 0 : c;
    }
    this.uncurl = 1 + UNCURL * Math.min(1, Math.max(0, (this.wound() - WOUND) / (Math.PI * 2 - WOUND)));
    const h = dt / SUBSTEPS;
    for (let s = 1; s <= SUBSTEPS; s++) {
      // The finger travels through the step, it does not jump at its start.
      this.substep(h, this.fingerWas + ((this.fingerX - this.fingerWas) * s) / SUBSTEPS);
    }
    this.fingerWas = this.fingerX;
    {
      // How fast the sheet turns about the spine, measured at its middle.
      const m = N >> 1, turn = Math.atan2(this.z[m], this.x[m]);
      this.turning += ((turn - this.turn) / dt - this.turning) * (1 - Math.exp(-dt / SPEED_TIME)); this.turn = turn;
    }

    // At rest? Only once nothing touches the sheet.
    let fastest = 0;
    for (let i = 1; i <= N; i++) fastest = Math.max(fastest, Math.sqrt(this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i]));
    this.quiet = this.holder < 0 && fastest < REST_SPEED ? this.quiet + 1 : 0;
    if (this.quiet >= REST_STEPS) {
      this.side = this.x[N] < 0 ? -1 : 1;
      this.moving = false; this.lay(this.side);
      // Settled only once every finger is off; one that is still down is ignored from here on.
      if (pointers.length === 0) this.settled = this.side < 0 ? 'flipped' : 'returned'; else this.ignored = pointers[0].id;
      return;
    }
    this.publish(0);
  }

  private letGo(): void {
    // Let go: from here the sheet moves on its own. A finger that had brought it to the spine from underneath has
    // sent it across.
    // So has a page that already leans over to the other side (its free edge past upright), however it got there.
    const tip = Math.atan2(this.z[N], this.x[N]);
    const under = this.contact === 'slipping' || this.contact === 'below' || this.contact === 'carried';
    this.over = (under && this.fingerX <= SPINE_ZONE) || tip > this.open * (this.turned ? 0.7 : 0.5);
    // The follow-through goes on at the speed the hand had, not at a speed of its own: no jolt as the finger lifts.
    this.swept = Math.max(0, this.turn); this.sweepRate = Math.min(SWEEP_RATE, Math.max(SWEEP_MIN, Math.abs(this.turning)));
    this.holder = -1; this.contact = null;
    // With the other half raised a page that goes back down is laid down too, at the same pace it would be stood up with.
    this.down = this.open < Math.PI && !this.over;
    if (this.down) this.swept = this.highest();
  }

  /** How far the sheet's direction turns along its length, from the one side to the other, rad: 2π is a loop. */
  private wound(): number {
    const { x, z } = this; let at = 0, low = 0, high = 0, ax = x[1] - x[0], az = z[1] - z[0];
    for (let i = 1; i < N; i++) {
      const bx = x[i + 1] - x[i], bz = z[i + 1] - z[i];
      at += Math.atan2(ax * bz - az * bx, ax * bx + az * bz); if (at < low) low = at; else if (at > high) high = at;
      ax = bx; az = bz;
    }
    return high - low;
  }

  /** The farthest any point has turned about the spine, rad. */
  private highest(): number {
    let most = 0; for (let i = 1; i <= N; i++) most = Math.max(most, Math.atan2(this.z[i], this.x[i]));
    return most;
  }

  /** Lets go of the sheet whoever holds it, and says which side it goes to. */
  land(): Settled {
    if (!this.moving) return this.settled ?? (this.side < 0 ? 'flipped' : 'returned');
    if (this.holder >= 0) this.letGo();
    return this.over ? 'flipped' : 'returned';
  }

  /** Takes hold of the sheet in the air by its free edge. */
  private catch(p: Pointer): void {
    const { x, z } = this;
    this.holder = p.id; this.contact = 'caught'; this.held = this.sheet.width; this.pulled = false; this.over = false; this.down = false;
    this.catchStart = this.fresh; this.fresh = false;
    this.catchX = x[N]; this.catchZ = z[N]; this.catchF = p.x; this.catchWay = 0;
    this.fingerX = this.fingerWas = this.last = p.x; this.fingerYWas = p.y; this.drag = 0;
  }

  /** How high the finger is at `fx` when it has the page by its edge, or pressed it (then came under it) further in. */
  private height(fx: number, edge: boolean): number {
    const width = this.sheet.width, from = this.grab / width, at = fx / width, come = Math.max(0, this.grab - fx) / width, land = (top: number): number =>
      Math.cos((Math.PI / 2) * Math.min(1, (top - at) / (top - LAND))); // level at the top, then ever steeper down
    if (edge) {
      const fall = Math.min(EDGE_FALL, from - EDGE_PEAK);
      return (this.v.edgeLift / 100) * width * (come < EDGE_PEAK ? Math.sin((Math.PI / 2) * (come / EDGE_PEAK)) : at > fall ? 1 : land(fall));
    }
    // Pressing on the sheet, the finger rises with the square of the way it has come …
    const lift = this.v.lift / 100, bend = Math.min(RISE_BEND, from), way = from - bend;
    if (at >= bend) return lift * width * come * come;
    // … then goes on as steeply as it came, ever less so, up to the highest point: over the other page already.
    const z = lift * way * way, slope = 2 * lift * way * (bend - RISE_TOP), top = Math.max(lift * RISE_LEAST, z + slope / 3);
    if (at <= RISE_TOP) return top * width * (this.open < Math.PI ? 1 : land(RISE_TOP)); // (a raised half is not laid upon from above)
    const t = (bend - at) / (bend - RISE_TOP), u = 1 - t;
    return width * (z * u * u * (1 + 2 * t) + slope * t * u * u + top * t * t * (3 - 2 * t));
  }

  /** The other half of the book, where it is raised: nothing goes through it. */
  private lean(): void {
    if (this.open === Math.PI) return;
    const { x, z, ox, oz } = this;
    for (let i = 1; i <= N; i++) { const into = x[i] * oz - z[i] * ox; if (into < 0) { x[i] -= into * oz; z[i] += into * ox; } }
  }

  /** The hand takes the page that lies on the finger, at the spine: from here it carries it (see `carried`). */
  private carry(fx: number, z0: number): void {
    const { x, z, seg } = this;
    let i = 1, best = Infinity;
    for (let j = 1; j <= N; j++) { const d = Math.hypot(x[j] - fx, z[j] - z0); if (d < best) { best = d; i = j; } }
    this.contact = 'carried'; this.held = i * seg; this.carryX = x[i]; this.carryZ = z[i]; this.carryT = 0; this.carryF = fx; this.carryH = this.held;
  }

  /**
   * What the carrying hand has of the page, `way` from the spine: the slack beyond a loose bow slides out through it.
   * `out` 0..1: how near it has to be to the free edge, whatever the slack.
   */
  private slip(way: number, out: number, h: number): void {
    const width = this.sheet.width, bow = way * CARRY_SLACK, rate = Math.min(1, (h * 1000) / this.v.glide);
    // On the way to the edge it starts from what the hand had, and that loses its slack at the same rate.
    if (out === 0) this.carryH = this.held; else if (this.carryH > bow) this.carryH -= (this.carryH - bow) * rate;
    const least = out > 0 ? this.carryH + (width - this.carryH) * out : 0, loose = Math.max(bow, least);
    // (Not where the paper points back at the spine in the hand: what slid out there would be folded onto itself.)
    const i = Math.min(N, Math.ceil((this.held - 1e-9) / this.seg)), folded = this.open < Math.PI && this.x[i] < this.x[i - 1];
    if (this.held > loose && !folded) this.held -= (this.held - loose) * rate;
    this.held = Math.min(width, Math.max(this.held, 1.02 * way, least));
  }

  private substep(h: number, fx: number): void {
    const { x, z, px, pz, vx, vz, w, seg } = this, v = this.v, width = this.sheet.width;
    const gravity = GRAVITY * v.weight;
    // Bending stiffness of one joint: thickness cubed, on the scale where stiffness and weight balance at BEND_LENGTH.
    const stiffness = (v.thickness ** 3 * BEND_LENGTH ** 3 * GRAVITY) / (seg * seg);
    const compliance = 1 / (stiffness * this.uncurl * h * h);
    const drag = Math.max(0, 1 - v.air * h);
    const sharpest = seg / (MIN_RADIUS * Math.sqrt(v.thickness)); // the most one joint may bend

    // Pressing on the sheet, the finger rises with the square of the way it has come toward the spine. Holding the
    // sheet by its edge it does what a hand does with a page's edge: steeply up at once, so that the sheet hangs
    // under it and curls the other way. Then it goes over the spine and down on the other side (see `height`).
    if (fx > this.grab) this.grab = fx;
    const come = Math.max(0, this.grab - fx) / width;
    let fz = this.holder < 0 ? 0 : this.height(fx, this.contact === 'edge');
    if ((this.contact === 'slipping' || this.contact === 'below') && fx <= (this.open < Math.PI ? RAISE_FROM * width : SPINE_ZONE)) this.carry(fx, fz + v.finger * Math.min(1, this.rise / (v.rise / 1000)));
    // Where the held point of the sheet goes.
    let cx = fx, cz = fz;
    if (this.contact === 'carried') {
      this.carryT += h;
      const pace = CARRY_SPEED * (this.open < Math.PI ? STANDING_PACE : 1) * h;
      const hand = this.carryF += Math.max(-pace, Math.min(pace, fx - this.carryF));
      cx = hand; cz = fz = this.height(hand, false);
      // Under the sheet on its own side, on top of it on the other: the finger's height goes out of it on the way.
      cz += v.finger * Math.min(1, Math.max(0, (hand + SPINE_ZONE) / (2 * SPINE_ZONE)));
      const b = Math.min(1, this.carryT / CARRY_EASE), e = b * b * (3 - 2 * b);
      cx = this.carryX + (cx - this.carryX) * e; cz = this.carryZ + (cz - this.carryZ) * e;
      // What is bent up between spine and hand pushes out through the hand toward the free edge, the more of it the
      // faster, until it stands as a loose bow; and the sheet never has less than the way there is long.
      if (this.open === Math.PI) this.slip(Math.hypot(cx, cz), 0, h);
    } else if (this.contact === 'caught') {
      // Highest over the spine, flattening out toward both ends. What the edge was off this path when it was caught
      // goes away with the finger's travel, for good: a finger that keeps still keeps the page still.
      const bell = (at: number): number => width * (CATCH_END + (CATCH_TOP - CATCH_END) * Math.cos((Math.PI / 2) * Math.min(1, Math.abs(at) / width)) ** 2);
      // (Taken off the raised half it is a long way from the finger: it comes down to it over what is left of the page,
      // and goes back up as the finger goes back.)
      const lifted = this.catchStart, room = Math.min(0.6 * width, Math.max(CATCH_BLEND * width, 0.85 * (width - this.catchF)));
      const near = 1 - Math.max(0, Math.min(1, (fx - this.catchF) / room));
      const travel = this.catchWay = Math.max(this.catchWay, Math.abs(fx - this.catchF)), off = this.catchX - this.catchF;
      // (Sideways never faster than the finger goes, or the edge would run against it.)
      cx = fx + off * (lifted ? near : 1) * Math.exp(lifted ? 0 : -travel / Math.max(CATCH_BLEND * width, 1.2 * Math.abs(off)));
      fz = cz = Math.max(0, bell(fx) + (this.catchZ - bell(this.catchF)) * (lifted ? near : 1) * Math.exp(lifted ? 0 : -travel / (CATCH_BLEND * width)));
    }
    this.fingerZ = fz;
    if (this.open < Math.PI) {
      if (this.contact === 'edge' && fx < EDGE_FALL * width) {
        // The other half is raised: the hand does not go down to it, it stands the edge up against it, and is there
        // when the finger is at the spine.
        const t = Math.min(1, 1 - fx / (EDGE_FALL * width)), u = 1 - t, top = (v.edgeLift / 100) * width;
        cx = u * u * EDGE_FALL * width + 2 * t * u * 0.25 * width + t * t * this.ox * width;
        cz = u * u * top + 2 * t * u * 0.75 * width + t * t * this.oz * width;
      } else if (this.contact === 'carried') {
        // The page is stood up against the raised half on the way to the spine: the held place swings up along it.
        const t = Math.max(0, Math.min(1, 1 - this.carryF / (RAISE_FROM * width))), e = t * t * (3 - 2 * t), r = 0.995 * width;
        cx += (r * this.ox - cx) * e; cz += (r * this.oz - cz) * e;
        // (And slides out to its edge meanwhile: what hung out of the hand would fold down over it.)
        this.slip(Math.hypot(cx, cz), Math.min(1, 1.6 * e), h);
      } else if (this.contact === 'caught' && fx < 0) cz = Math.max(cz, CATCH_TOP * width);
      const into = cx * this.oz - cz * this.ox; // how far it would go into the other half (negative)
      if (into < 0) { cx -= into * this.oz; cz += into * this.ox; }
      if (this.contact === 'edge' || this.contact === 'carried') this.fingerZ = cz;
    }

    // ---- the finger on top ----
    if (this.contact === 'above') {
      // A sheet cannot be pulled away from its spine: a finger moving outwards just slides along it.
      if (fx > this.held) this.held = fx;
      // Pushed toward the spine, the arch pulls the sheet out from under the finger bit by bit.
      else if (fx < this.last) this.held = Math.min(width, this.held + ((this.last - fx) * v.slide) / 100);
      if (fx >= width) { this.contact = null; this.holder = -1; } // slid off the free edge
      else if (this.held >= width - seg / 2) { this.contact = 'slipping'; this.rise = 0; } // the edge is out
    }
    this.last = fx;
    // The finger has the sheet by one point: pressed from above, or gripped at the edge.
    const onTop = this.contact === 'above' || this.contact === 'edge' || this.contact === 'caught' || this.contact === 'carried';
    // A gripped edge that is brought to the spine is carried on over it, as the hand would.
    const reach = Math.min(1, Math.max(0, fx / width));
    let tx = this.contact === 'edge' && this.open === Math.PI ? fx - 2 * SPINE_ZONE * (1 - reach) * (1 - reach) * (1 - reach) : cx, tz = cz;
    // The sheet reaches only so far from its spine: a finger that goes further takes the held point to the end of
    // that reach and no further, or the paper would have to stretch.
    // (Only then: a sheet lying flat is exactly at its reach, and must not be squeezed for it — it would arch.)
    const far = Math.sqrt(tx * tx + tz * tz), most = this.held;
    if (onTop && far > most) { tx *= most / far; tz *= most / far; }
    // `first`: the first point of the sheet beyond the finger. Everything before it is between spine and finger.
    const first = onTop ? Math.min(N, Math.max(1, Math.ceil((this.held - 1e-9) / seg))) : N + 1;
    for (let i = 1; i <= N; i++) w[i] = 1;
    // The sheet sticks to the finger at one point of its length, wherever between two points of the chain that is.
    const stick = (): void => {
      const at = Math.min(this.held, width - 1e-6) / seg, i = Math.floor(at), t = at - i;
      const dx = tx - ((1 - t) * x[i] + t * x[i + 1]), dz = tz - ((1 - t) * z[i] + t * z[i + 1]);
      if (i === 0) { if (t > 0.05) { x[1] += dx / t; z[1] += dz / t; } return; }
      const k = 1 / ((1 - t) * (1 - t) + t * t);
      x[i] += dx * (1 - t) * k; z[i] += dz * (1 - t) * k; x[i + 1] += dx * t * k; z[i + 1] += dz * t * k;
    };

    // A page that nothing holds does not balance on its spine: the binding tips it to the side it already leans to,
    // the harder the higher it stands.
    let tip = 0;
    if (this.holder < 0) {
      let lean = 0; for (let i = 1; i <= N; i++) lean += x[i]; tip = TIP * Math.max(-1, Math.min(1, lean / N / 20));
    }
    for (let i = 1; i <= N; i++) {
      px[i] = x[i]; pz[i] = z[i];
      if (w[i]) { vz[i] -= gravity * h; if (tip) vx[i] += tip * Math.max(0, z[i] / width) * h; x[i] += vx[i] * h; z[i] += vz[i] * h; }
    }
    if (onTop) stick();

    // A perfectly flat strip squeezed from its ends does not know which way to buckle; real paper is never that flat
    // and the page below is in the way, so it goes up. Give the squeezed part the faintest upward bow.
    // (A held edge is lifted, which settles the question by itself — unless its lift is set to nothing.)
    if ((this.contact === 'above' || (this.contact === 'edge' && v.edgeLift < 1)) && tx < this.held - 0.01) {
      for (let i = 1; i < first; i++) { const bow = 0.3 * Math.sin((Math.PI * i) / first); if (z[i] < bow) z[i] = bow; }
    }

    // A page is not a door on a hinge: the binding holds it flat where it leaves the spine. Taken by its edge, even
    // stiff paper therefore stays on the page near the spine and bends only out toward the finger — it is the first
    // joint of the chain, wanting to carry straight on from the page under it. The hold eases as the edge is brought
    // to the spine, where the page has to stand up to go across.
    // (The same holds for a corner that is pulled: it is the corner that folds, the rest of the page stays down.)
    if ((this.contact === 'edge' || (this.pulled && this.contact)) && v.binding > 0) {
      const hold = v.binding * Math.min(1, Math.max(0, tx / (0.35 * width)));
      const bb = x[1] * x[1] + z[1] * z[1];
      if (hold > 1e-3 && bb > 1e-12) {
        const gx = -z[1] / bb, gz = x[1] / bb, lambda = -Math.atan2(z[1], x[1]) / (gx * gx + gz * gz + compliance / hold);
        x[1] += gx * lambda; z[1] += gz * lambda;
      }
    }

    // Nor is a held edge a point on a pin. Fingers that take a page by its edge turn it as they go: up at first, and
    // by the middle of the way the edge looks back at the spine. It is this turn of the hand that rolls the page over
    // into a curl, stiff paper too. Here it is the stretch of the chain in the fingers, wanting to point where the
    // hand has turned it.
    if (this.contact === 'edge' && v.grip > 0) {
      const i = Math.min(N - 1, Math.floor(Math.min(this.held, width - 1e-6) / seg));
      const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], dd = dx * dx + dz * dz;
      if (dd > 1e-12) {
        const turned = Math.PI * Math.min(1, come / EDGE_TURN) ** 0.7;
        let off = Math.atan2(dz, dx) - turned; off = Math.atan2(Math.sin(off), Math.cos(off));
        const gx = -dz / dd, gz = dx / dd, lambda = -off / (2 * (gx * gx + gz * gz) + compliance / v.grip);
        x[i + 1] += gx * lambda; z[i + 1] += gz * lambda; if (i > 0) { x[i] -= gx * lambda; z[i] -= gz * lambda; }
      }
    }

    // Bending: every joint wants to be straight.
    for (let i = 1; i < N; i++) {
      const w0 = i === 1 ? 0 : w[i - 1], w1 = w[i], w2 = w[i + 1];
      if (!w0 && !w1 && !w2) continue;
      const ax = x[i] - x[i - 1], az = z[i] - z[i - 1], bx = x[i + 1] - x[i], bz = z[i + 1] - z[i];
      const aa = ax * ax + az * az, bb = bx * bx + bz * bz;
      if (aa < 1e-12 || bb < 1e-12) continue;
      const angle = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
      const g0x = -az / aa, g0z = ax / aa, g2x = -bz / bb, g2z = bx / bb, g1x = -g0x - g2x, g1z = -g0z - g2z;
      // Compliant constraint: the stiffer the paper, the closer this comes to forcing the joint straight.
      const lambda = -angle / (w0 * (g0x * g0x + g0z * g0z) + w1 * (g1x * g1x + g1z * g1z) + w2 * (g2x * g2x + g2z * g2z) + compliance);
      if (w0) { x[i - 1] += g0x * lambda; z[i - 1] += g0z * lambda; }
      if (w1) { x[i] += g1x * lambda; z[i] += g1z * lambda; }
      if (w2) { x[i + 1] += g2x * lambda; z[i + 1] += g2z * lambda; }
    }

    // ---- the finger underneath ----
    // The sheet rests on the finger: nothing of it may lie below the straight line from the spine to the top of the
    // finger. The part beyond the finger is carried by the sheet's own stiffness.
    const under = this.contact === 'slipping' || this.contact === 'below';
    if (under) {
      this.rise += h;
      const up = v.rise / 1000;
      if (this.contact === 'slipping' && this.rise >= up) this.contact = 'below'; // the finger is up under the sheet
      // The same finger on the same path: it was on the sheet, now the sheet is on it, a finger's height further up.
      const height = fz + v.finger * Math.min(1, this.rise / up);
      const sx = Math.max(seg, fx), len = Math.sqrt(sx * sx + height * height);
      if (this.pulled && fx > SPINE_ZONE) {
        // A corner that was pulled and has slipped off lies folded over the finger, and only there is it lifted: the
        // page is not propped up from the spine like a tent. The finger carries what is right above it. (Brought to
        // the spine, it is a page being turned like any other, and is propped up as one.)
        const lift = MAX_SPEED * h, half = v.finger / 2;
        for (let i = 1; i <= N; i++) if (Math.abs(x[i] - fx) <= half && z[i] < height) z[i] = Math.min(height, z[i] + lift);
      } else if (len > 1e-6 && height > 0) {
        const ux = sx / len, uz = height / len, lift = MAX_SPEED * h;
        for (let i = 1; i <= N; i++) {
          const along = x[i] * ux + z[i] * uz, side = ux * z[i] - uz * x[i]; // side < 0: under the line
          // (lifted onto it no faster than the sheet may move: the finger comes up under the sheet, it does not hit it)
          if (along > 0 && along < len && side < 0) { const up = Math.max(side, -lift); x[i] += uz * up; z[i] -= ux * up; }
        }
      }
    }

    // While the finger presses the sheet down, the hump cannot lean over the spine: the other half of the book is there.
    // So it has to go the other way — up, and over the finger.
    // A book does not open perfectly flat either: the page leaves the gutter leaning toward its own side.
    if (this.contact === 'above' && v.gutter) for (let i = 1; i < first; i++) if (x[i] < z[i] * GUTTER_LEAN) x[i] = z[i] * GUTTER_LEAN;
    // Nor does a page go over on its own while the finger under it is still out on the page: however hard it springs
    // up, it stands against the gutter and comes back down. Only a finger at the spine takes it across.
    // A finger that has come to the spine under the page and lets go there has sent it across: the hand's
    // follow-through turns the page on round the spine and lays it on the other side. Every point that lags behind is
    // turned about the spine (which keeps the sheet's shape), no faster than the sheet may move. While the finger
    // stays, nothing is forced: the sheet simply rests on it.
    let round = -1;
    // Let go, the sheet's pace picks up gently from the hand's: it lies down briskly instead of drifting the last part
    // of the way, and without a jolt at the start.
    const brisk = this.open < Math.PI ? BRISK : 1;
    if (this.holder < 0) this.sweepRate = Math.min(SWEEP_RATE * brisk, this.sweepRate + SWEEP_GAIN * brisk * brisk * brisk * h);
    if (this.over && this.holder < 0) {
      round = this.swept = Math.min(this.open, this.swept + this.sweepRate * h);
    }
    if (this.down && this.holder < 0) {
      // Down again: what stands higher than the hand's way back is turned down about the spine, not faster than it goes.
      const cap = this.swept = Math.max(0, this.swept - this.sweepRate * h);
      for (let i = 1; i <= N; i++) {
        const r = Math.sqrt(x[i] * x[i] + z[i] * z[i]); if (r < 1) continue;
        const at = Math.atan2(z[i], x[i]); if (at <= cap) continue;
        const to = Math.max(cap, at - 2 * this.sweepRate * h);
        x[i] = r * Math.cos(to); z[i] = r * Math.sin(to);
      }
    }
    if (round > 0) {
      // A lagging part comes along at the sweep's own speed plus some of the gap, at most twice as fast as the sweep:
      // it catches up smoothly, without whipping the rest of the sheet along.
      for (let i = 1; i <= N; i++) {
        const r = Math.sqrt(x[i] * x[i] + z[i] * z[i]); if (r < 1) continue;
        const at = Math.atan2(z[i], x[i]); if (at >= round) continue;
        const to = Math.min(round, at + (this.sweepRate + Math.min(this.sweepRate, CATCH_UP * (round - at))) * h);
        x[i] = r * Math.cos(to); z[i] = r * Math.sin(to);
      }
    }
    if (under && v.gutter && fx > SPINE_ZONE) for (let i = 1; i <= N; i++) if (x[i] < z[i] * GUTTER_LEAN && px[i] >= pz[i] * GUTTER_LEAN - 1) x[i] = z[i] * GUTTER_LEAN;

    // A sheet just let go keeps whatever bend the finger pressed into it, and that bend springs open: unchecked it
    // flings the sheet round the spine faster than the hand ever moved it. No point turns about the spine faster than
    // the sheet's pace (a little over it, so that the sheet can still change its shape); the sheet's length is
    // restored right after.
    if (this.holder < 0) {
      // (No trigonometry per point: how far a point turned is read off the cross and dot products of where it was and
      // where it is; one that turned too far is put back on its old direction turned by the most allowed.)
      const most = this.sweepRate * RELEASE_SPREAD * h, cosMost = Math.cos(most), sinMost = Math.sin(most);
      for (let i = 1; i <= N; i++) {
        const r = Math.sqrt(x[i] * x[i] + z[i] * z[i]), r0 = Math.sqrt(px[i] * px[i] + pz[i] * pz[i]); if (r < 1 || r0 < 1) continue;
        const cross = px[i] * z[i] - pz[i] * x[i], dot = px[i] * x[i] + pz[i] * z[i];
        if (dot / (r * r0) >= cosMost) continue; // turned less than `most` (either way)
        const ux = px[i] / r0, uz = pz[i] / r0, s = cross >= 0 ? sinMost : -sinMost;
        x[i] = r * (ux * cosMost - uz * s); z[i] = Math.max(0, r * (uz * cosMost + ux * s));
      }
    }
    // Paper does not stretch. Outwards from the spine, then back, so that both ends are honoured.
    // (A sheet hanging by its edge has its whole weight on the chain: it takes a few more passes to hold its length.)
    const passes = this.contact === 'edge' ? DISTANCE_PASSES * 3 : DISTANCE_PASSES;
    for (let pass = 0; pass < passes; pass++) for (let k = 0; k < N; k++) {
      if (onTop && k === 0) stick();
      const i = pass % 2 === 0 ? k : N - 1 - k, wa = i === 0 ? 0 : w[i], wb = w[i + 1];
      if (!wa && !wb) continue;
      const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], d = Math.sqrt(dx * dx + dz * dz) || 1e-9, e = (d - seg) / d / (wa + wb);
      if (wa) { x[i] += dx * e * wa; z[i] += dz * e * wa; }
      if (wb) { x[i + 1] -= dx * e * wb; z[i + 1] -= dz * e * wb; }
    }
    if (onTop) stick();
    // The page underneath, on both sides of the spine.
    for (let i = 1; i <= N; i++) if (w[i] && z[i] < 0) z[i] = 0;
    this.lean();
    // With the far end free, one exact pass outwards from the spine leaves no stretch at all. (With the finger holding
    // the sheet down, both ends are fixed and such a pass would only push the whole error into the last segment.)
    if (!onTop) {
      for (let k = 0; k < N; k++) {
        const dx = x[k + 1] - x[k], dz = z[k + 1] - z[k], d = Math.sqrt(dx * dx + dz * dz) || 1e-9, e = (d - seg) / d;
        x[k + 1] -= dx * e; z[k + 1] -= dz * e;
      }
      // Paper cannot bend tighter than its smallest radius, nor curl round into a loop. Most of the time it does
      // neither, and a look at each joint is all this costs.
      const tightCos = Math.cos(sharpest) * seg * seg, sweepCos = Math.cos(MAX_SWEEP) * seg * seg;
      const ox = x[1], oz = z[1];
      let fine = true;
      for (let k = 1; k < N && fine; k++) {
        const ax = x[k] - x[k - 1], az = z[k] - z[k - 1], bx = x[k + 1] - x[k], bz = z[k + 1] - z[k];
        fine = ax * bx + az * bz >= tightCos && bx * ox + bz * oz >= sweepCos;
      }
      if (!fine) {
        // Rebuild the sheet outwards from the spine, joint by joint, within both limits. A joint that was already
        // beyond a limit (the crease the finger has just let go of) is not snapped back: it is only kept from going
        // further, and the sheet's own springiness straightens it.
        let base = 0, before = 0, wasBase = 0, wasBefore = 0;
        for (let k = 0; k < N; k++) {
          let at = Math.atan2(z[k + 1] - z[k], x[k + 1] - x[k]), was = Math.atan2(pz[k + 1] - pz[k], px[k + 1] - px[k]);
          if (k === 0) { base = at; wasBase = was; }
          else {
            at = before + Math.atan2(Math.sin(at - before), Math.cos(at - before)); // unwrapped: the same turn as the joint's
            was = wasBefore + Math.atan2(Math.sin(was - wasBefore), Math.cos(was - wasBefore));
            const most = Math.max(sharpest, Math.abs(was - wasBefore)), sweep = Math.max(MAX_SWEEP, Math.abs(was - wasBase));
            at = Math.min(before + most, Math.max(before - most, at));
            at = Math.min(base + sweep, Math.max(base - sweep, at));
          }
          let nx = x[k] + seg * Math.cos(at), nz = z[k] + seg * Math.sin(at);
          // The page underneath wins over both: a point that would go through it lands on it, at the segment's length.
          if (nz < 0) { nz = 0; nx = x[k] + Math.sign(Math.cos(at) || 1) * Math.sqrt(Math.max(0, seg * seg - z[k] * z[k])); const lands = Math.atan2(-z[k], nx - x[k]); at = before + Math.atan2(Math.sin(lands - before), Math.cos(lands - before)); }
          x[k + 1] = nx; z[k + 1] = nz; before = at; wasBefore = was;
        }
      }
      for (let i = 1; i <= N; i++) if (z[i] < 0) z[i] = 0;
      this.lean();
    }

    for (let i = 1; i <= N; i++) {
      let ux = ((x[i] - px[i]) / h) * drag, uz = ((z[i] - pz[i]) / h) * drag;
      const speed = Math.sqrt(ux * ux + uz * uz);
      if (speed > MAX_SPEED) { ux *= MAX_SPEED / speed; uz *= MAX_SPEED / speed; }
      if (z[i] <= 0) {
        if (uz < 0) uz = 0; // lying on the page, a point does not bounce …
        const slow = PAGE_FRICTION * gravity * h; // … and rubs against it
        ux = Math.abs(ux) <= slow ? 0 : ux - Math.sign(ux) * slow;
      }
      vx[i] = ux; vz[i] = uz;
    }
    if (this.contact === 'above') {
      // How far has the hump come over the finger? The angle at the finger up to the top of the hump: well under 90°
      // while the hump stands between spine and finger, 90° when its top is right above the finger, more once it
      // hangs over it. Far enough over, and the sheet slips off.
      let top = 0;
      for (let i = 1; i < first; i++) if (z[i] > z[top]) top = i;
      const bent = z[top] - fz > 1 ? (Math.atan2(z[top] - fz, fx - x[top]) * 180) / Math.PI : 0;
      // A finger that has reached the spine has no hump left to bend: the sheet comes off there in any case.
      if (bent >= v.slip || fx <= (this.open < Math.PI ? RAISE_FROM * width : seg * 2)) { this.contact = 'slipping'; this.rise = 0; } // the finger lets go: see below
    }
    // Internal damping: neighbouring points drag each other along, so a ripple dies while a sweep of the whole sheet does not.
    let lx = 0, lz = 0;
    for (let i = 1; i <= N; i++) {
      const nx = i < N ? vx[i + 1] : vx[i], nz = i < N ? vz[i + 1] : vz[i], cx = vx[i], cz = vz[i];
      if (w[i]) { vx[i] += SMOOTHING * ((lx + nx) / 2 - cx); vz[i] += SMOOTHING * ((lz + nz) / 2 - cz); }
      lx = cx; lz = cz;
    }
  }

  /** Copies the chain into the mesh and the section. `flat`: 1 or -1 writes the exact flat grid instead. */
  private publish(flat: 0 | 1 | -1): void {
    const { positions } = this.mesh, cols = N + 1, pts = this.section.points, k = this.k;
    if (flat) {
      flatGrid(positions, cols, ROWS, this.real);
      if (flat < 0) for (let i = 0; i < positions.length; i += 3) { const s = positions[i]; positions[i] = s === 0 ? 0 : s * this.ox; if (this.oz) positions[i + 2] = s * this.oz; }
    } else {
      if (this.curvature === 0) for (let r = 0; r < ROWS; r++) for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        positions[i] = this.x[c] * k; positions[i + 1] = (r * this.real.height) / (ROWS - 1); positions[i + 2] = this.z[c] * k;
      } else {
        // The chain is the sheet's section along the line where it was taken; the sheet is the cone through it.
        const { fan, spot, seg } = this, high = this.real.height / k;
        buildFan(fan, this.x, this.z, seg, this.curvature, this.takenY);
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < cols; c++) {
          const i = (r * cols + c) * 3;
          fanPoint(fan, seg, c * seg, (r * high) / (ROWS - 1), spot, 0);
          // The fan is made of the chain's angles, not of its points: far from the base line a wedge that lies on the
          // page in the chain may come out tilted down. Paper does not go through the page: it lies on it.
          positions[i] = spot[0] * k; positions[i + 1] = spot[1] * k; positions[i + 2] = spot[2] < 0 ? 0 : spot[2] * k;
        }
      }
    }
    for (let c = 0; c < cols; c++) { pts[c * 2] = this.x[c] * k; pts[c * 2 + 1] = this.z[c] * k; }
    // The finger as drawn: its pad while it presses the sheet, its full height as soon as it is underneath.
    // One finger, one size, one path: a circle standing on the height the finger has risen to.
    const radius = this.v.finger / 2;
    this.section.finger = this.contact && this.holder >= 0 ? { x: this.fingerX * k, z: (this.fingerZ + radius) * k, radius: radius * k, contact: this.contact } : null;
  }
}

export function createRodModel(): PaperModel { return new RodModel(); }
