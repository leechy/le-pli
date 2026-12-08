import { test, expect } from '@playwright/test';
import { STEP, defaults, models, pointersAt, stepTime, type TimedEvent } from '../../packages/le-pli/src/paper';
import { scenarios } from '../../stand/scenarios';

/** The angle (°) of the sheet's middle and of its free edge, seen from the spine, every step until it settles. */
function angles(events: readonly TimedEvent[], values: Record<string, number> = {}) {
  const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...values });
  const last = events[events.length - 1].t, out: { t: number; mid: number; tip: number }[] = [];
  for (let n = 1; ; n++) {
    const t = stepTime(n); m.step(STEP, pointersAt(events, t));
    const s = m.section!.points, k = s.length - 2, h = (s.length / 2) & ~1;
    out.push({ t, mid: (Math.atan2(s[h + 1], s[h]) * 180) / Math.PI, tip: (Math.atan2(s[k + 1], s[k]) * 180) / Math.PI });
    if ((t >= last && m.settled) || t > last + 6000) return { out, last, settled: m.settled, end: t };
  }
}
/** Mean angular speed (°/s) of the middle between two times. */
const speed = (a: ReturnType<typeof angles>, from: number, to: number) => {
  const p = a.out.find(o => o.t >= from)!, q = a.out.find(o => o.t >= to)!;
  return (q.mid - p.mid) / ((q.t - p.t) / 1000);
};

/** Pushed from the middle all the way to the spine and let go there at once, without stopping. */
function pushed(): TimedEvent[] {
  const events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: 380, y: 400 }];
  for (let i = 1; i <= 150; i++) events.push({ t: i * 8, id: 1, type: 'move', x: 380 - (360 * i) / 150, y: 400 });
  events.push({ t: 1200, id: 1, type: 'up', x: 20, y: 400 });
  return events;
}

test('let go at the spine, the page goes on as fast as the hand took it, no faster', () => {
  const a = angles(pushed());
  expect(a.settled).toBe('flipped');
  const hand = speed(a, a.last - 200, a.last);
  // Right after the finger lifts (where the jolt was): the page picks up speed gently later, not in a jump.
  let fastest = 0;
  for (let t = a.last; t < a.last + 150; t += 50) fastest = Math.max(fastest, speed(a, t, t + 50));
  expect(hand).toBeGreaterThan(30);
  expect(fastest).toBeLessThan(Math.max(hand, 120) * 1.5);
});

test('a page taken across by its edge lies down quickly once let go', () => {
  const a = angles(scenarios['edge-flip'].events);
  expect(a.settled).toBe('flipped');
  expect(a.end - a.last).toBeLessThan(900);
});

test('a page let go before the spine comes back down quickly too', () => {
  const a = angles(scenarios['push-return'].events);
  expect(a.settled).toBe('returned');
  expect(a.end - a.last).toBeLessThan(900);
});

test('a page sent over lies down without a long last crawl', () => {
  const a = angles(pushed());
  // From the moment its free edge is within 10° of lying down to the end.
  const near = a.out.find(o => o.t > a.last && o.tip > 170)!;
  expect(a.end - near.t).toBeLessThan(250);
});
