import { test, expect } from '@playwright/test';
import { createBook, offCentre, type Book } from '../../packages/le-pli/src/book';

const W = 400, H = 560;
function make(pages: number, page = 0, hard = true): Book {
  const papers: (string | undefined)[] = Array(pages).fill(undefined); if (hard) papers[0] = papers[pages - 1] = 'hard';
  const b = createBook({ papers, display: 'spread', page }); b.setPageSize({ width: W, height: H }); return b;
}
const at = (b: Book): number => offCentre(b.frame(), b.pageCount, b.mesh, W);
/** Where the book is, frame after frame, until nothing moves. */
function run(b: Book, from = 0): number[] { const out = [at(b)]; let t = from; while (b.turning && t < from + 20000) { t += 16; b.advance(t); out.push(at(b)); } return out; }
const steps = (v: number[]): number => Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])));

test('closed at the front, closed at the back, open', () => {
  expect(at(make(12, 0))).toBe(-0.5); expect(at(make(12, 11))).toBe(0.5); expect(at(make(12, 5))).toBe(0); expect(at(make(12, 1))).toBe(0);
  // An odd number of pages: the last leaf has nothing on its back, the book ends with a page on the right.
  expect(at(make(11, 10))).toBe(0);
});

for (const hard of [true, false]) test(`it moves with ${hard ? 'the cover' : 'the first page'}, without a jump, both ways`, () => {
  const b = make(12, 0, hard);
  expect(b.flip('forward', 0)).toBe(true);
  const open = run(b); expect(open[0]).toBe(-0.5); expect(open.at(-1)).toBe(0); expect(steps(open)).toBeLessThan(0.08);
  expect(open.filter(x => x > -0.45 && x < -0.05).length).toBeGreaterThan(5);
  expect(b.flip('backward', 30000)).toBe(true);
  const close = run(b, 30000); expect(close.at(-1)).toBe(-0.5); expect(steps(close)).toBeLessThan(0.08);
});

test('the back cover closes the book into the middle', () => {
  const b = make(12, 9); expect(b.flip('forward', 0)).toBe(true);
  const v = run(b); expect(v[0]).toBe(0); expect(v.at(-1)).toBe(0.5); expect(steps(v)).toBeLessThan(0.08);
});

for (const [from, to] of [[0, 5], [5, 0], [0, 39], [39, 0], [20, 39], [39, 20]]) test(`a jump from ${from} to ${to} moves it without a jump`, () => {
  const b = make(40, from), before = at(b);
  expect(b.goToPage(to, 0)).toBe(true);
  const v = run(b); expect(v[0]).toBeCloseTo(before, 5); expect(v.at(-1)).toBe(to === 0 ? -0.5 : to === 39 ? 0.5 : 0); expect(steps(v)).toBeLessThan(0.15);
});
