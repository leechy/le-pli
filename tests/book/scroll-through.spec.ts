import { test, expect } from '@playwright/test';
import { createBook, type Book, type Touch } from '../../packages/le-pli/src/book';

const W = 400, H = 560;
function make(o: object = {}): Book { const b = createBook({ papers: Array(12).fill(undefined), page: 5, scrollThrough: true, ...o }); b.setPageSize({ width: W, height: H }); return b; }
/** A finger along the points, 8 ms apart, then its end; what the book said and told on the way. */
function finger(b: Book, points: [number, number][], end: 'up' | 'cancel', pointer: Touch['pointer'] = 'touch', t0 = 0) {
  const told: string[] = []; b.onturnstart = d => told.push(`start ${d.direction}`); b.onturnend = d => told.push(`end ${d.turned}`); let t = t0;
  points.forEach(([x, y], i) => { b.touch({ type: i ? 'move' : 'down', id: 1, x, y, t, pointer }); b.advance(t); t += 8; });
  const turning = b.turning; const [x, y] = points.at(-1)!; b.touch({ type: end, id: 1, x, y, t, pointer }); while (b.turning && t < t0 + 9000) { t += 8; b.advance(t); }
  return { told, turning, page: b.page };
}
const line = (x0: number, y0: number, x1: number, y1: number, n = 40): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

for (const display of ['spread', 'single'] as const) {
  test(`${display}: a finger that goes up or down leaves the book alone`, () => {
    for (const x of [380, 200, 30]) for (const [dx, dy] of [[0, -200], [0, 200], [-30, -200], [40, 200]]) {
      const r = finger(make({ display }), line(x, 300, x + dx, 300 + dy, 12), 'cancel'); expect(r.told, `x${x} ${dx},${dy}`).toEqual([]); expect(r.page).toBe(5);
    }
  });
  test(`${display}: one that goes across turns, aslant too`, () => {
    for (const dy of [0, 120, -120]) { const r = finger(make({ display }), line(380, 300, display === 'single' ? 10 : -280, 300 + dy), 'up'); expect(r.told).toEqual(['start forward', 'end true']); expect(r.page).toBe(display === 'single' ? 6 : 7); }
  });
}

test('a mouse and a pen turn as ever, whichever way they go; and so does a finger without the setting', () => {
  for (const pointer of ['mouse', 'pen'] as const) expect(finger(make(), line(380, 300, 380, 200, 10), 'up', pointer).told[0]).toBe('start forward');
  expect(finger(make({ scrollThrough: false }), line(380, 300, 380, 200, 10), 'up').told[0]).toBe('start forward'); expect(createBook({ papers: [] }).scrollThrough).toBe(false);
});

test('one page: the outer quarters still say which page by themselves', () => {
  expect(finger(make({ display: 'single' }), line(385, 300, 398, 300, 6), 'up').told[0]).toBe('start forward');
  expect(finger(make({ display: 'single' }), line(20, 300, 5, 300, 6), 'up').told[0]).toBe('start backward');
});

test('a page in the air is not caught by a finger that scrolls, and is by one that goes across', () => {
  const b = make(); b.flip('forward', 0, { speed: 0.4 }); let t = 0; while (t < 320) { t += 8; b.advance(t); }
  finger(b, line(60, 300, 60, 100, 10), 'cancel', 'touch', t); expect(b.page).toBe(7);
  const c = make(); c.flip('forward', 0, { speed: 0.4 }); t = 0; while (t < 320) { t += 8; c.advance(t); }
  finger(c, line(60, 300, 380, 300), 'up', 'touch', t); expect(c.page).toBe(5);
});

test('taps still turn, if taps are to', () => {
  const b = make({ tapToTurn: true }); expect(finger(b, [[300, 300], [301, 301]], 'up').page).toBe(7);
  expect(finger(make({ tapToTurn: true }), [[300, 300], [301, 301]], 'cancel').told).toEqual([]);
});
