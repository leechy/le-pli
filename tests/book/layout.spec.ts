import { test, expect } from '@playwright/test';
import { layoutBook, parseRoom } from '../../packages/le-pli/src/book/layout';

const NONE = parseRoom(0);

test('a spread fills the box', () => {
  expect(layoutBook({ width: 1200, height: 800 }, { display: 'spread', aspect: 0.75, room: NONE }))
    .toEqual({ page: { width: 600, height: 800 }, spine: { x: 600, y: 0 }, height: 800 });
});

test('room keeps space around the pages', () => {
  expect(layoutBook({ width: 1200, height: 800 }, { display: 'spread', aspect: 0.75, room: parseRoom(40) }))
    .toEqual({ page: { width: 540, height: 720 }, spine: { x: 600, y: 40 }, height: 800 });
});

test('a wide box: the pages are centred, as large as the height allows', () => {
  const l = layoutBook({ width: 2000, height: 800 }, { display: 'spread', aspect: 0.75, room: NONE });
  expect(l.page).toEqual({ width: 600, height: 800 });
  expect(l.spine).toEqual({ x: 1000, y: 0 });
});

test('single: the spine is the page\'s left edge', () => {
  expect(layoutBook({ width: 600, height: 800 }, { display: 'single', aspect: 0.75, room: NONE }).spine).toEqual({ x: 0, y: 0 });
  const tall = layoutBook({ width: 600, height: 1000 }, { display: 'single', aspect: 0.75, room: NONE });
  expect(tall.page).toEqual({ width: 600, height: 800 });
  expect(tall.spine).toEqual({ x: 0, y: 100 });
});

test('no height: it follows from the width', () => {
  expect(layoutBook({ width: 1200, height: null }, { display: 'spread', aspect: 0.75, room: parseRoom('10 0') }))
    .toEqual({ page: { width: 600, height: 800 }, spine: { x: 600, y: 10 }, height: 820 });
});

test('a box with no size gives a zero page', () => {
  for (const box of [{ width: 0, height: 0 }, { width: 0, height: null }, { width: 100, height: 0 }, { width: 50, height: 400 }]) {
    const l = layoutBook(box, { display: 'spread', aspect: 0.75, room: parseRoom(40) });
    for (const v of [l.page.width, l.page.height, l.spine.x, l.spine.y, l.height]) expect(Number.isFinite(v)).toBe(true);
    expect(l.page.width >= 0 && l.page.height >= 0).toBe(true);
  }
  expect(layoutBook({ width: 0, height: 0 }, { display: 'spread', aspect: 0.75, room: NONE }).page).toEqual({ width: 0, height: 0 });
});

test('room is written like padding', () => {
  expect(parseRoom(12)).toEqual({ top: 12, right: 12, bottom: 12, left: 12 });
  expect(parseRoom('10 20')).toEqual({ top: 10, right: 20, bottom: 10, left: 20 });
  expect(parseRoom('1 2 3')).toEqual({ top: 1, right: 2, bottom: 3, left: 2 });
  expect(parseRoom('1px 2px 3px 4px')).toEqual({ top: 1, right: 2, bottom: 3, left: 4 });
  expect(parseRoom('nonsense')).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  expect(parseRoom('')).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
});

test('whatever the box, the pages lie on whole px and have whole sizes', () => {
  for (const display of ['spread', 'single'] as const) for (const aspect of [0.8, 0.75, 1 / Math.SQRT2]) for (let w = 300; w < 1200; w += 37) {
    const l = layoutBook({ width: w + 0.33, height: 761.7 }, { display, aspect, room: { top: 40, right: 16, bottom: 40, left: 16 } });
    for (const v of [l.page.width, l.page.height, l.spine.x, l.spine.y]) expect(Number.isInteger(v)).toBe(true);
    expect(l.spine.x + l.page.width).toBeLessThanOrEqual(w - 14); expect(l.page.height).toBeLessThanOrEqual(682.7);
  }
});
