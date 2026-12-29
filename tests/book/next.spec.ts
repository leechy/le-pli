import { test, expect } from '@playwright/test';
import { createBook, type Book } from '../../packages/le-pli/src/book';

// Turning on while the last leaf is still in the air: a finger beside it takes the next one, and it finishes by itself.
const W = 400, H = 560;
function make(display: 'spread' | 'single', page: number, paper = 'book'): { b: Book; log: string[] } {
  const b = createBook({ papers: Array(12).fill(undefined), display, page, paper, opening: 105 }); b.setPageSize({ width: W, height: H }); b.perspective = 0.4;
  const log: string[] = []; b.onturnstart = d => log.push(`${d.direction} ${d.leaf}`); b.onpagechange = d => log.push(`page ${d.page}`); b.onturnend = d => log.push(d.turned ? 'turned' : 'stayed'); return { b, log };
}
let id = 1;
/** A drag from x0 to x1 (page widths from the spine) and `after` ms more; returns the time. */
function drag(b: Book, t: number, x0: number, x1: number, ms = 240, after = 0): number {
  const n = ++id; b.touch({ type: 'down', id: n, x: x0 * W, y: 200, t }); const t0 = t;
  while (t < t0 + ms) { t += 8; b.touch({ type: 'move', id: n, x: (x0 + ((x1 - x0) * (t - t0)) / ms) * W, y: 200, t }); b.advance(t); }
  b.touch({ type: 'up', id: n, x: x1 * W, y: 200, t }); for (const end = t + after; t < end; ) { t += 8; b.advance(t); }
  return t;
}
const settle = (b: Book, t: number) => { const t0 = t; while (b.turning && t < t0 + 6000) { t += 8; b.advance(t); } return t - t0; };

for (const paper of ['magazine', 'book', 'card', 'hard']) for (const display of ['spread', 'single'] as const) {
  test(`${display}, ${paper}: four pages one after another, on and back`, () => {
    const { b } = make(display, display === 'spread' ? 1 : 2, paper); let t = 0; const step = display === 'spread' ? 2 : 1, first = b.page;
    for (let i = 1; i <= 4; i++) { t = drag(b, t, 0.95, display === 'spread' ? -0.3 : 0.1, 240, 40); b.advance(t); }
    settle(b, t); expect(b.page).toBe(first + 4 * step); t += 9000;
    for (let i = 1; i <= 4; i++) t = drag(b, t, display === 'spread' ? -0.95 : 0.1, display === 'spread' ? 0.3 : 0.8, 240, 40);
    expect(settle(b, t)).toBeLessThan(1200); expect(b.page).toBe(first);
  });
}

test('a tap beside the leaf in the air does not catch it: the turn is finished at once for the application', () => {
  const { b, log } = make('spread', 1); let t = drag(b, 0, 0.95, -0.35, 300, 16);
  expect(b.turning).toBe(true); expect(b.page).toBe(1);
  b.touch({ type: 'down', id: 99, x: 0.9 * W, y: 200, t });
  expect(log).toEqual(['forward 1', 'turned', 'page 3', 'forward 2']);
  const f = b.frame(); expect(f).toMatchObject({ left: 1, under: 6, sheet: { front: 4, back: 5 }, trailing: [{ front: 2, back: 3 }] });
  b.touch({ type: 'up', id: 99, x: 0.9 * W, y: 200, t: t + 60 });
  for (const end = t + 300; t < end; ) { t += 8; b.advance(t); }
  expect(b.frame().trailing).toBeUndefined(); expect(b.frame().left).toBe(3); // it lies there now
  settle(b, t); expect(b.page).toBe(3); expect(log.at(-1)).toBe('stayed');
});

test('on the leaf itself a finger still catches it', () => {
  const { b, log } = make('spread', 1), t = drag(b, 0, 0.95, -0.2, 300, 16), m = b.mesh.positions; let far = 0; for (let i = 0; i < m.length; i += 3) far = Math.min(far, m[i]);
  drag(b, t, (far * 0.6) / W, 0.9, 400); settle(b, t + 400); expect(b.page).toBe(1); expect(log).toEqual(['forward 1', 'stayed']);
});

test('one page: the first quarter is for the previous page while a page comes down, the last for the next while one goes up', () => {
  const down = make('single', 5); let t = drag(down.b, 0, 0.1, 0.7, 240, 16); expect(down.b.turning).toBe(true);
  drag(down.b, t, 0.1, 0.8); settle(down.b, t + 240); expect(down.b.page).toBe(3); expect(down.log.filter(l => l.startsWith('backward'))).toEqual(['backward 4', 'backward 3']);
  const up = make('single', 5); t = drag(up.b, 0, 0.95, 0.35, 240, 16); expect(up.b.turning).toBe(true);
  drag(up.b, t, 0.95, 0.1); settle(up.b, t + 240); expect(up.b.page).toBe(7);
});

test('next() and prev() again while a leaf is in the air: each turns one more', () => {
  const { b } = make('spread', 1); let t = 0; for (let i = 0; i < 4; i++) { expect(b.flip('forward', t)).toBe(true); for (const end = t + 120; t < end; ) { t += 8; b.advance(t); } }
  settle(b, t); expect(b.page).toBe(9);
});

test('up and down take the same time from the middle of the way', () => {
  const up = make('single', 5), down = make('single', 5); const a = settle(up.b, drag(up.b, 0, 0.95, 0.45)), z = settle(down.b, drag(down.b, 0, 0.1, 0.6));
  expect(Math.max(a, z)).toBeLessThan(420); expect(Math.abs(a - z)).toBeLessThan(200);
});
