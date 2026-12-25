import { test, expect } from '@playwright/test';
import { STEP, defaults, models, stepTime, type Pointer } from '../../packages/le-pli/src/paper';

// The way the model's finger goes, as a hand does: up once, over the spine and down on the other side, and the sheet
// stays with it until the finger is lifted. The page is 600 wide, so lengths here are the model's own.
const W = 600;
interface Shot { t: number; x: number; z: number; near: number; edge: { x: number; z: number }; contact: string | null }

function run(hand: (t: number, edge: { x: number; z: number }) => number | null, until: number) {
  const m = models.rod(); m.reset({ width: W, height: 800 }, defaults(m));
  const shots: Shot[] = []; let edge = { x: W, z: 0 };
  for (let n = 1; stepTime(n) <= until; n++) {
    const t = stepTime(n), x = hand(t, edge), down: Pointer[] = x === null ? [] : [{ id: 1, x, y: 400 }];
    m.step(STEP, down);
    const s = m.section!, p = s.points, f = s.finger; edge = { x: p[p.length - 2], z: p[p.length - 1] };
    let near = Infinity;
    if (f) for (let i = 0; i < p.length; i += 2) near = Math.min(near, Math.hypot(p[i] - f.x, p[i + 1] - f.z));
    shots.push({ t, x: f ? f.x : NaN, z: f ? f.z - f.radius : NaN, near, edge, contact: f?.contact ?? null });
    if (m.settled && x === null) break;
  }
  return { shots, settled: m.settled };
}
/** From x0 to x1 in `ms`, then held there. */
const drag = (x0: number, x1: number, ms: number) => (t: number) => x0 + (x1 - x0) * Math.min(1, t / ms);
/** The finger's height has one hump: up to the highest point, then only down. */
function oneHump(shots: Shot[]): Shot {
  const s = shots.filter(o => o.contact), top = s.reduce((a, b) => (b.z > a.z ? b : a)), at = s.indexOf(top);
  for (let i = at + 1; i < s.length; i++) expect(s[i].z, `x ${s[i].x.toFixed(0)}`).toBeLessThanOrEqual(s[i - 1].z + 0.5);
  for (let i = 1; i <= at; i++) expect(s[i].z, `x ${s[i].x.toFixed(0)}`).toBeGreaterThanOrEqual(s[i - 1].z - 0.5);
  return top;
}
const heightAt = (shots: Shot[], x: number) => shots.filter(o => o.contact).reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).z;

for (const from of [370, 490]) test(`taken at ${from}: up past the spine, then down onto the other page`, () => {
  const { shots } = run(drag(from, -510, 1500), 1600), top = oneHump(shots);
  expect(top.x).toBeLessThan(-0.15 * W); expect(top.x).toBeGreaterThan(-0.5 * W);
  expect(top.z).toBeGreaterThan(0.3 * W); expect(top.z).toBeLessThan(0.45 * W);
  expect(heightAt(shots, -510)).toBeLessThan(0.03 * W);
});

test('taken by the edge: up at once, then ever lower across the spine', () => {
  const { shots } = run(drag(585, -510, 1500), 1600), top = oneHump(shots);
  expect(top.x).toBeGreaterThan(0.2 * W);
  expect(heightAt(shots, 0) / top.z).toBeGreaterThan(0.7); expect(heightAt(shots, 0) / top.z).toBeLessThan(0.95);
  expect(heightAt(shots, -250) / top.z).toBeLessThan(0.65);
  expect(heightAt(shots, -510)).toBeLessThan(0.03 * W);
});

for (const [from, ms] of [[370, 200], [370, 1500], [490, 200], [490, 1500], [585, 200]] as const) {
  test(`taken at ${from} and carried over in ${ms} ms, the sheet stays with the finger until it is lifted`, () => {
    const { shots, settled } = run(t => (t < ms + 1500 ? drag(from, -200, ms)(t) : null), 8000);
    const held = shots.filter(o => o.t > ms + 400 && o.t < ms + 1490);
    for (const o of held) { expect(o.contact).not.toBeNull(); if (from !== 585) expect(o.near).toBeLessThan(60); }
    // It hangs from the hand: it has not lain down on the other page.
    expect(held[held.length - 1].z).toBeGreaterThan(0.2 * W);
    const last = shots.filter(o => o.t < ms + 1490).pop()!;
    if (from === 585) expect(last.edge.z).toBeGreaterThan(0.2 * W);
    expect(settled).toBe('flipped');
  });
}

test('carried over the spine and back, the page comes back with the finger', () => {
  const { settled } = run(t => (t < 800 ? drag(370, -250, 800)(t) : t < 2000 ? drag(-250, 350, 1000)(t - 800) : null), 8000);
  expect(settled).toBe('returned');
});

test('caught in the air, the finger goes over in one hump, highest at the spine', () => {
  // Pushed to the spine and let go; caught by its edge a moment later and taken across to the far side and back.
  let from = NaN;
  const { shots } = run((t, edge) => {
    if (t <= 1000) return 585 - 0.5 * t; // to x = 85
    if (t < 1080) return null;
    if (Number.isNaN(from)) from = edge.x;
    if (t < 1700) return from + (560 - from) * ((t - 1080) / 620);
    return Math.max(-560, 560 - 1120 * ((t - 1700) / 1200));
  }, 2950);
  const across = shots.filter(o => o.t > 1720 && o.contact), top = oneHump(across);
  expect(Math.abs(top.x)).toBeLessThan(0.1 * W);
  expect(top.z).toBeGreaterThan(0.6 * W);
  // No sudden drops along the way.
  for (let i = 1; i < across.length; i++) expect(Math.abs(across[i].z - across[i - 1].z)).toBeLessThan(15);
});
