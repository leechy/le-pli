import { test, expect } from '@playwright/test';
import { createBook, type Book, type Hand } from '../../packages/le-pli/src/book';
import { anyHand } from '../../packages/le-pli/src/autoplay';

const W = 400, H = 560;
function make(o: object = {}): Book { const b = createBook({ papers: Array(12).fill(undefined), page: 5, ...o }); b.setPageSize({ width: W, height: H }); return b; }
/** Plays a turn; returns how long it took and the leaf's shape a third of a second in. */
function turn(b: Book, way: 'forward' | 'backward', hand?: Hand) {
  expect(b.flip(way, 0, hand)).toBe(true); let t = 0, mid: Float32Array | null = null, finite = true;
  while (b.turning && t < 9000) { t += 8; b.advance(t); if (t === 336) mid = Float32Array.from(b.mesh.positions); if (b.turning) for (const v of b.mesh.positions) if (!Number.isFinite(v)) finite = false; }
  expect(b.turning).toBe(false); expect(finite).toBe(true); return { ms: t, mid: mid! };
}

test('wherever the hand takes the page, however it goes, the page turns', () => {
  const setups = [{}, { display: 'single', opening: 105 }, { display: 'single' }];
  for (const setup of setups) for (const paper of ['newspaper', 'magazine', 'book', 'card', 'hard']) for (const [x, y, drift, speed] of [[0.3, 0.95, -0.1, 0.4], [0.3, 0.5, 0, 1], [0.7, 0.1, 0.3, 1], [1, 0.95, -0.3, 1], [1, 0.1, 0.3, 0.4]]) {
    for (const way of ['forward', 'backward'] as const) { const b = make({ ...setup, paper }), from = b.page; turn(b, way, { finger: { x, y }, drift, speed }); expect(Math.sign(b.page - from), `${JSON.stringify(setup)} ${paper} ${way} x${x} y${y} speed ${speed}`).toBe(way === 'forward' ? 1 : -1); }
  }
});

test('without a hand it turns just as before', () => {
  const a = turn(make(), 'forward'), b = turn(make(), 'forward', {}), c = turn(make(), 'forward', { finger: { x: NaN, y: 0 }, speed: NaN, drift: Infinity, pause: -5 });
  expect(Array.from(b.mid)).toEqual(Array.from(a.mid)); expect(Array.from(c.mid)).toEqual(Array.from(a.mid)); expect(b.ms).toBe(a.ms);
});

test('a slower hand takes longer, a stop halfway holds the page there', () => {
  const usual = turn(make(), 'forward').ms; expect(turn(make(), 'forward', { speed: 0.5 }).ms).toBeGreaterThan(usual + 250);
  const stopped = turn(make(), 'forward', { pause: 600 }).ms; expect(stopped).toBeGreaterThan(usual + 450); expect(stopped).toBeLessThan(usual + 1000);
});

test('a hand that goes up on its way turns the page aslant', () => {
  const skew = (drift: number) => { const { mid, } = turn(make({ paper: 'magazine' }), 'forward', { finger: { x: 1, y: 0.9 }, drift, speed: 0.6 }), cols = 49, rows = mid.length / 3 / cols; let most = 0; for (let c = 0; c < cols; c++) most = Math.max(most, Math.abs(mid[c * 3 + 2] - mid[((rows - 1) * cols + c) * 3 + 2])); return most; };
  expect(skew(0)).toBeLessThan(1); expect(skew(-0.4)).toBeGreaterThan(8);
});

test('a finger catches the page from a made-up hand, stopped halfway or not', () => {
  for (const pause of [0, 800]) { const b = make(); b.flip('forward', 0, { pause, speed: 0.5 }); for (let t = 8; t <= 304; t += 8) b.advance(t);
    expect(b.touch({ type: 'down', id: 1, x: 40, y: 280, t: 305 })).toBe('take'); for (let t = 312; t < 700; t += 8) { b.touch({ type: 'move', id: 1, x: 40 + (t - 312) * 0.8, y: 280, t }); b.advance(t); }
    b.touch({ type: 'up', id: 1, x: 350, y: 280, t: 700 }); let t = 700; while (b.turning && t < 8000) { t += 8; b.advance(t); } expect(b.turning).toBe(false); expect(b.page).toBe(5); }
});

test('the hand of autoplay takes the page anywhere from 30 % to the edge, top to bottom, all places alike', () => {
  const hands = Array.from({ length: 4000 }, () => anyHand()), share = (f: (h: Hand) => boolean) => hands.filter(f).length / hands.length;
  for (const h of hands) { expect(h.finger!.x).toBeGreaterThanOrEqual(0.3); expect(h.finger!.x).toBeLessThanOrEqual(1); expect(h.finger!.y).toBeGreaterThanOrEqual(0); expect(h.finger!.y).toBeLessThanOrEqual(1); expect(Math.abs(h.drift!)).toBeGreaterThan(0.03); }
  for (let i = 0; i < 7; i++) expect(share(h => h.finger!.x >= 0.3 + i / 10 && h.finger!.x < 0.4 + i / 10)).toBeCloseTo(1 / 7, 1);
  for (let i = 0; i < 5; i++) expect(share(h => h.finger!.y >= i / 5 && h.finger!.y < (i + 1) / 5)).toBeCloseTo(0.2, 1);
  // The higher, the steeper; from the very bottom a little up.
  const steep = (y: number) => { const h = anyHand({ x: 0.6, y }); expect(h.finger).toEqual({ x: 0.6, y }); return h.drift! / 0.6; };
  expect(steep(0.05)).toBeGreaterThan(steep(0.35)); expect(steep(0.35)).toBeGreaterThan(steep(0.7)); expect(steep(0.98)).toBeLessThan(0);
});

test('one page shown: a page brought aslant stands flat before the hand lets go of it', () => {
  for (const paper of ['magazine', 'book', 'card']) for (const [x, y, drift] of [[0.33, 0.62, 0.12], [0.5, 0.65, 0.17], [0.8, 0.2, 0.6]]) {
    const b = make({ display: 'single', opening: 105, paper }); b.flip('forward', 0, { finger: { x, y }, drift, speed: 0.4 }); let t = 0, held = true, skew = -1;
    while (b.turning && t < 5000) { t += 8; const was = Float32Array.from(b.mesh.positions); b.advance(t); if (held && t > 400 && !b.section?.finger) { held = false; const cols = 49, rows = was.length / 3 / cols; skew = 0; for (let c = 0; c < cols; c++) { const i = c * 3, k = ((rows - 1) * cols + c) * 3; skew = Math.max(skew, Math.hypot(was[i] - was[k], was[i + 2] - was[k + 2])); } } }
    expect(skew, `${paper} x${x} y${y}`).toBeGreaterThanOrEqual(0); expect(skew, `${paper} x${x} y${y}`).toBeLessThan(12);
  }
});
