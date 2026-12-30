import { test, expect } from '@playwright/test';
import { createBook } from '../../packages/le-pli/src/book';

// One page shown, and the half of the book that is not shown raised toward the reader: a leaf leans on it.
const W = 400, H = 560, OPEN = (105 * Math.PI) / 180;
function run(opening: number, paper: string, from: number, to: number, ms: number) {
  const b = createBook({ papers: Array(8).fill(undefined), display: 'single', page: 3, paper, opening }); b.setPageSize({ width: W, height: H });
  let through = 0, t = 0, finite = true;
  b.touch({ type: 'down', id: 1, x: from * W, y: H / 2, t: 0 });
  while (t < ms + 5000) {
    t += 8; if (t <= ms) b.touch({ type: t === ms ? 'up' : 'move', id: 1, x: (from + ((to - from) * t) / ms) * W, y: H / 2, t });
    b.advance(t); if (t > ms && !b.turning) break;
    const p = b.mesh.positions; for (let i = 0; i < p.length; i += 3) { if (!Number.isFinite(p[i])) finite = false; through = Math.max(through, p[i + 2] * Math.cos(OPEN) - p[i] * Math.sin(OPEN)); }
  }
  expect(finite).toBe(true);
  return { page: b.page, after: t - ms, through };
}

for (const paper of ['newspaper', 'magazine', 'book', 'card', 'hard']) {
  test(`${paper}: turned within the page's own width, forward and back`, () => {
    for (const from of [0.95, 0.55]) { const r = run(105, paper, from, 0.05, 600); expect(r.page, `from ${from}`).toBe(4); expect(r.through).toBeLessThan(1); expect(r.after).toBeLessThan(350); }
    for (const from of [0.06, -0.1]) { const r = run(105, paper, from, 0.8, 600); expect(r.page, `from ${from}`).toBe(2); expect(r.through).toBeLessThan(1); }
    expect(run(105, paper, 0.06, 0.2, 200).page).toBe(3); // a little way back: it stays
  });
}

test('there is far less to wait for than with the book lying flat', () => {
  expect(run(105, 'book', 0.95, 0.05, 600).after).toBeLessThan(run(180, 'book', 0.95, 0.05, 600).after / 3);
});

test('opening is kept within 90 and 180, and a spread ignores it', () => {
  const b = createBook({ papers: Array(6).fill(undefined), opening: 105 }); b.setPageSize({ width: W, height: H });
  expect(b.flip('forward', 0)).toBe(true); for (let t = 0; t < 5000 && b.turning; t += 8) b.advance(t);
  expect(b.page).toBe(1);
  b.setOpening(20); expect(b.opening).toBe(90); b.setOpening(NaN); expect(b.opening).toBe(100); expect(createBook({ papers: [] }).opening).toBe(100);
});

test('flip turns both ways with the other half raised', () => {
  const b = createBook({ papers: Array(6).fill(undefined), display: 'single', page: 2, opening: 105 }); b.setPageSize({ width: W, height: H });
  for (const [way, page] of [['forward', 3], ['backward', 2]] as const) { expect(b.flip(way, 0)).toBe(true); for (let t = 0; t < 5000 && b.turning; t += 8) b.advance(t); expect(b.page).toBe(page); }
});

test('the page turned last stands on the raised half, and the one before it while that one is in the hand', () => {
  const b = createBook({ papers: Array(6).fill(undefined), display: 'single', opening: 105 }); b.setPageSize({ width: W, height: H });
  const settle = () => { for (let t = 0; t < 5000 && b.turning; t += 8) b.advance(t); };
  expect(b.frame().standing).toBeUndefined(); // the cover: nothing has been turned
  b.flip('forward', 0); expect(b.frame().standing).toBeUndefined(); settle(); expect(b.frame().standing).toBe(0);
  b.flip('forward', 0); expect(b.frame()).toMatchObject({ standing: 0, sheet: { front: 1 } }); settle(); expect(b.frame().standing).toBe(1);
  b.flip('backward', 0); expect(b.frame()).toMatchObject({ standing: 0, sheet: { front: 1 } }); settle(); expect(b.frame().standing).toBe(0);
  b.setPage(4); expect(b.frame().standing).toBe(3);
  b.setOpening(180); expect(b.frame().standing).toBeUndefined();
  b.setOpening(105); b.setDisplay('spread'); expect(b.frame().standing).toBeUndefined();
});
