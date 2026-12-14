import { test, expect } from '@playwright/test';
import { STEP, defaults, models, stepTime, type Pointer } from '../../packages/le-pli/src/paper';

// A sheet let go is caught again by a finger while it is still in the air: it does not fly on past the hand.

/** Runs the rod model step by step; `hand(t, edge)` says which pointers are down at time t (ms), given the free edge. */
function run(hand: (t: number, edge: { x: number; z: number }) => Pointer[], until = 6000) {
  const m = models.rod(); m.reset({ width: 600, height: 800 }, defaults(m));
  const log: { t: number; x: number; z: number; tip: number }[] = [];
  let edge = { x: 600, z: 0 };
  for (let n = 1; ; n++) {
    const t = stepTime(n); m.step(STEP, hand(t, edge));
    const s = m.section!.points, k = s.length - 2;
    edge = { x: s[k], z: s[k + 1] };
    log.push({ t, ...edge, tip: (Math.atan2(edge.z, edge.x) * 180) / Math.PI });
    if (m.settled || t > until) return { log, settled: m.settled, end: t };
  }
}
/** A hand that pushes the sheet from its middle to the spine and lets go there (1 s), as in rod-release. */
const push = (t: number): Pointer[] => t <= 1200 ? [{ id: 1, x: 380 - Math.min(360, (360 * t) / 1200), y: 400 }] : [];

test('a sheet let go is caught in the air where its edge is, and held there', () => {
  let caughtAt: { x: number; z: number } | null = null;
  const r = run((t, edge) => {
    if (t <= 1200) return push(t);
    if (t < 1300) return [];
    caughtAt ??= { ...edge };
    return t < 2300 ? [{ id: 2, x: caughtAt.x, y: 400 }] : [];
  });
  const at = (ms: number) => r.log.find(o => o.t >= ms)!;
  // Held still for a second, the edge stays near where it was caught: it neither flies on nor drops.
  expect(Math.abs(at(2250).tip - at(1300).tip)).toBeLessThan(15);
  // No jump at the catch.
  expect(Math.hypot(at(1310).x - at(1300).x, at(1310).z - at(1300).z)).toBeLessThan(20);
});

test('caught in the air and taken back, the page comes back', () => {
  let from: number | null = null;
  const r = run((t, edge) => {
    if (t <= 1200) return push(t);
    if (t < 1300) return [];
    from ??= edge.x;
    if (t < 2100) return [{ id: 2, x: from + ((500 - from) * Math.min(1, (t - 1300) / 600)), y: 400 }];
    return [];
  });
  expect(r.settled).toBe('returned');
});

test('caught anywhere over the page, then carried across, the page goes over', () => {
  const r = run(t => {
    if (t <= 1200) return push(t);
    if (t < 1250) return [];
    if (t < 2400) return [{ id: 2, x: 300 - Math.max(0, Math.min(1, (t - 1700) / 500)) * 700, y: 400 }];
    return [];
  });
  // The finger stayed half a second at 300 before carrying it: the page waited for it.
  expect(r.settled).toBe('flipped');
  expect(r.end).toBeGreaterThan(2400);
});
