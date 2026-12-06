import { test, expect } from '@playwright/test';
import { firstShown, leafCount, leafPaper, leafSides, shown, spreadOf } from '../../packages/le-pli/src/book/leaves';

test('spread: leaves, sides and what each spread shows', () => {
  expect([0, 1, 2, 5, 6].map(n => leafCount(n, 'spread'))).toEqual([0, 1, 1, 3, 3]);
  expect(leafSides(0, 6, 'spread')).toEqual({ front: 0, back: 1 });
  expect(leafSides(2, 6, 'spread')).toEqual({ front: 4, back: 5 });
  expect(shown(0, 6, 'spread')).toEqual({ left: null, right: 0 });
  expect(shown(1, 6, 'spread')).toEqual({ left: 1, right: 2 });
  expect(shown(3, 6, 'spread')).toEqual({ left: 5, right: null });
  expect([0, 1, 2, 3, 4, 5].map(p => spreadOf(p, 'spread'))).toEqual([0, 1, 1, 2, 2, 3]);
  expect([0, 1, 2, 3].map(s => firstShown(s, 6, 'spread'))).toEqual([0, 1, 3, 5]);
});

test('single: every page is a leaf of its own', () => {
  expect([0, 1, 5].map(n => leafCount(n, 'single'))).toEqual([0, 1, 5]);
  expect(leafSides(3, 5, 'single')).toEqual({ front: 3, back: null });
  expect(shown(2, 5, 'single')).toEqual({ left: null, right: 2 });
  expect(shown(5, 5, 'single')).toEqual({ left: null, right: null });
  expect(spreadOf(4, 'single')).toBe(4);
  expect(firstShown(4, 5, 'single')).toBe(4);
});

test('edge counts', () => {
  expect(shown(0, 0, 'spread')).toEqual({ left: null, right: null });
  expect(shown(0, 0, 'single')).toEqual({ left: null, right: null });
  expect(shown(0, 1, 'spread')).toEqual({ left: null, right: 0 });
  expect(shown(1, 1, 'spread')).toEqual({ left: null, right: null });
  expect(leafSides(2, 5, 'spread')).toEqual({ front: 4, back: null });
  expect(shown(3, 5, 'spread')).toEqual({ left: null, right: null }); // past the last spread (5 pages: spreads 0..2)
  expect(shown(2, 5, 'spread')).toEqual({ left: 3, right: 4 });
});

test('the paper a leaf turns with', () => {
  expect(leafPaper(0, [undefined, 'hard'], 'book', 'spread')).toBe('hard');
  expect(leafPaper(0, ['hard', 'card'], 'book', 'spread')).toBe('hard');
  expect(leafPaper(0, ['card', undefined], 'book', 'spread')).toBe('card');
  expect(leafPaper(0, [undefined, 'magazine'], 'book', 'spread')).toBe('magazine');
  expect(leafPaper(0, [undefined, undefined], 'book', 'spread')).toBe('book');
  expect(leafPaper(1, ['card', 'hard'], 'book', 'single')).toBe('hard');
  expect(leafPaper(0, ['card', 'hard'], 'book', 'single')).toBe('card');
});
