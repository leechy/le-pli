import { test, expect } from '@playwright/test';
import { createBook, type Book } from '../../packages/le-pli/src/book';

// cover, its endpaper, pages 2..5, the back endpaper, the back cover
const PAPERS = ['hard', undefined, undefined, undefined, undefined, undefined, undefined, 'hard'], PASTED = [false, true, false, false, false, false, true, false];
function make(display: 'single' | 'spread', page = 0, opening = 105): Book { const b = createBook({ papers: PAPERS, pasted: PASTED, display, page, opening }); b.setPageSize({ width: 400, height: 560 }); return b; }
const turn = (b: Book, way: 'forward' | 'backward'): void => { b.flip(way, 0); for (let t = 0; t < 6000 && b.turning; t += 8) b.advance(t); };

for (const opening of [105, 180]) test(`one page (${opening}°): the front endpaper is no page to stop at, the back one is the last before the cover`, () => {
  const b = make('single', 0, opening), seen = [b.page]; for (let i = 0; i < 6; i++) { turn(b, 'forward'); seen.push(b.page); }
  expect(seen).toEqual([0, 2, 3, 4, 5, 6, 7]);
  const back = [b.page]; for (let i = 0; i < 6; i++) { turn(b, 'backward'); back.push(b.page); } expect(back).toEqual([7, 6, 5, 4, 3, 2, 0]);
});

test('one page: it is the back of the cover, in the hand and standing', () => {
  const b = make('single'); b.flip('forward', 0); expect(b.frame()).toMatchObject({ under: 2, sheet: { front: 0, back: 1 } });
  for (let t = 0; t < 6000 && b.turning; t += 8) b.advance(t); expect(b.frame()).toMatchObject({ under: 2, standing: 0, standingBack: 1 });
  b.flip('backward', 9000); expect(b.frame()).toMatchObject({ under: 2, sheet: { front: 0, back: 1, mirror: false } }); expect(b.frame().standing).toBeUndefined();
  const c = make('single', 4); expect(c.frame().standing).toBe(3); expect(c.frame().standingBack).toBeUndefined();
});

test('a spread shows it as before; coming from there to one page, the book goes to the page next to it', () => {
  const b = make('spread'); turn(b, 'forward'); expect(b.page).toBe(1); expect(b.frame()).toMatchObject({ left: 1, under: 2 });
  let told = 0; b.onpagechange = d => { told = d.page; }; b.setDisplay('single'); expect(b.page).toBe(2); expect(told).toBe(2);
  b.setPage(6); expect(b.page).toBe(6); b.setPage(1); expect(b.page).toBe(2);
});

test('one page: the last leaf of paper uncovers the back endpaper; that one turns as a board, with the cover on its back', () => {
  const b = make('single', 5); b.flip('forward', 0); expect(b.frame()).toMatchObject({ under: 6, sheet: { front: 5, back: null } });
  for (let t = 0; t < 6000 && b.turning; t += 8) b.advance(t);
  expect(b.frame()).toMatchObject({ under: 6, standing: 5 }); expect(b.isCover(6)).toBe(true); expect(b.isCover(5)).toBe(false);
  b.flip('forward', 9000); b.advance(9150); expect(b.frame()).toMatchObject({ under: 7, sheet: { front: 6, back: 7 } });
  // A board: straight from the spine to the edge.
  const { positions: p, cols } = b.mesh, end = Math.hypot(p[(cols - 1) * 3], p[(cols - 1) * 3 + 2]); expect(p[(cols - 1) * 3 + 2]).toBeGreaterThan(5); expect(end).toBeCloseTo(400, 0);
});
