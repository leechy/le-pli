import { test, expect } from '@playwright/test';
import { createBook, type Book } from '../../packages/le-pli/src/book';

const W = 400, H = 560;
function make(o: { display?: 'single' | 'spread'; page?: number; paper?: string; opening?: number } = {}): Book {
  const b = createBook({ papers: Array(14).fill(undefined), display: o.display ?? 'single', page: o.page ?? 6, paper: o.paper, opening: o.opening ?? 105, tapToTurn: true }); b.setPageSize({ width: W, height: H }); b.perspective = 0.4; return b;
}
let id = 1;
function tap(b: Book, t: number, x: number, over: 'text' | 'blank' = 'text'): void { const n = ++id; b.touch({ type: 'down', id: n, x: x * W, y: 200, t, over }); b.touch({ type: 'up', id: n, x: x * W, y: 200, t: t + 60 }); }
const run = (b: Book, t: number, ms: number): number => { for (const end = t + ms; t < end; ) { t += 8; b.advance(t); } return t; };
const settle = (b: Book, t: number): number => { const t0 = t; while (b.turning && t - t0 < 6000) { t += 8; b.advance(t); } return t - t0; };

test('one page: a tap in the first quarter turns back, anywhere else on', () => {
  for (const [x, page] of [[0.05, 5], [0.24, 5], [-0.1, 5], [0.26, 7], [0.5, 7], [0.74, 7], [0.95, 7]]) { const b = make(); tap(b, 0, x); settle(b, 60); expect(b.page, `at ${x}`).toBe(page); }
});

for (const display of ['single', 'spread'] as const) for (const paper of ['book', 'hard']) {
  test(`${display}, ${paper}: every one of many quick taps turns a page, both ways`, () => {
    const step = display === 'single' ? 1 : 2;
    for (const [x, way, from] of display === 'single' ? [[0.1, -1, 9], [0.5, 1, 2], [0.9, 1, 2]] : [[-0.5, -1, 11], [0.5, 1, 1]]) for (const gap of [90, 180, 400]) {
      const b = make({ display, page: from, paper }); let t = 0; for (let k = 0; k < 5; k++) { tap(b, t, x); t = run(b, t + 60, gap); }
      expect(settle(b, t)).toBeLessThan(1500); expect(b.page, `at ${x}, every ${gap} ms`).toBe(from + way * step * 5);
    }
  });
}

test('at the ends a tap that way does nothing, and the book goes on answering', () => {
  const first = make({ page: 0 }); tap(first, 0, 0.1); settle(first, 60); expect(first.page).toBe(0); tap(first, 1000, 0.5); settle(first, 1060); expect(first.page).toBe(1);
  const last = make({ page: 13 }); tap(last, 0, 0.9); settle(last, 60); expect(last.page).toBe(13); tap(last, 1000, 0.1); settle(last, 1060); expect(last.page).toBe(12);
});

test('on and then back at once: the same page again', () => { const b = make(); tap(b, 0, 0.9); const t = run(b, 60, 100); tap(b, t, 0.1); settle(b, t + 60); expect(b.page).toBe(6); });

test('one page: to the eye a page comes back as fast as one goes', () => {
  /** When the leaf has left the page (going), or lies on it (coming). */
  const seen = (way: 'forward' | 'backward'): number => { const b = make(); b.flip(way, 0); let t = 0, at = 0; while (b.turning) { t += 8; b.advance(t); if (!b.turning) break; const p = b.mesh.positions; let far = 0; for (let i = 0; i < p.length; i += 3) far = Math.max(far, way === 'forward' ? p[i] : p[i + 2]); if (far > (way === 'forward' ? 60 : 25)) at = t; } return at; };
  expect(Math.abs(seen('forward') - seen('backward'))).toBeLessThan(120); expect(seen('backward')).toBeLessThan(320);
});
