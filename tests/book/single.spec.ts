import { test, expect } from '@playwright/test';
import { createBook, type Book, type Interaction, type Over } from '../../packages/le-pli/src/book';

// One page shown. The first quarter of its width takes the previous page, the last quarter the page itself; between
// them the way the finger goes says which: toward the spine turns the page, away from it brings the previous one down.
const W = 400;
function book(page = 2, opening = 105, interaction: Interaction = 'turn'): Book {
  const b = createBook({ papers: Array(5).fill(undefined), display: 'single', page, opening, interaction }); b.setPageSize({ width: W, height: 560 }); return b;
}
function drag(b: Book, from: number, to: number, o: { over?: Over; ms?: number } = {}): { log: string[]; first: string } {
  const log: string[] = [], ms = o.ms ?? 500; b.onturnstart = d => log.push(d.direction);
  const first = b.touch({ type: 'down', id: 1, x: from * W, y: 250, t: 0, over: o.over });
  let t = 0; for (; t < ms; ) { t += 10; b.touch({ type: 'move', id: 1, x: (from + ((to - from) * t) / ms) * W, y: 250, t }); b.advance(t); }
  b.touch({ type: 'up', id: 1, x: to * W, y: 250, t }); for (let i = 0; i < 800 && b.turning; i++) { t += 8; b.advance(t); }
  return { log, first };
}

for (const opening of [105, 180]) {
  test(`the outer quarters say it at once, the middle waits for the way (${opening}°)`, () => {
    const down = (x: number): string => { const b = book(2, opening); let d = 'none yet'; b.onturnstart = e => { d = e.direction; }; expect(b.touch({ type: 'down', id: 1, x: x * W, y: 250, t: 0 })).toBe('take'); return d; };
    expect([0.05, 0.24].map(down)).toEqual(['backward', 'backward']);
    expect([0.26, 0.5, 0.74].map(down)).toEqual(['none yet', 'none yet', 'none yet']);
    expect([0.76, 0.98].map(down)).toEqual(['forward', 'forward']);
  });

  test(`from the middle: left turns the page, right brings the previous one down (${opening}°)`, () => {
    for (const x of [0.3, 0.5, 0.7]) {
      const on = book(2, opening); expect(drag(on, x, opening < 180 ? 0.02 : -0.6)).toEqual({ log: ['forward'], first: 'take' }); expect(on.page, `forward from ${x}`).toBe(3);
      const back = book(2, opening); expect(drag(back, x, 0.97)).toEqual({ log: ['backward'], first: 'take' }); expect(back.page, `back from ${x}`).toBe(1);
    }
  });
}

test('in the middle a press that goes nowhere, or only up and down, turns nothing', () => {
  const b = book(), log = drag(b, 0.5, 0.505).log;
  b.touch({ type: 'down', id: 2, x: 200, y: 100, t: 5000 }); for (let i = 1; i <= 20; i++) b.touch({ type: 'move', id: 2, x: 201, y: 100 + i * 10, t: 5000 + i * 10 }); b.touch({ type: 'up', id: 2, x: 201, y: 300, t: 5300 });
  expect(log).toEqual([]); expect(b.turning).toBe(false); expect(b.page).toBe(2);
  expect(drag(b, 0.5, 0.97).log).toEqual(['backward']); // and the next touch is a new one
});

test('where there is no page that way, the quarter waits for the way too', () => {
  const first = book(0); drag(first, 0.1, 0.9); expect(first.page).toBe(0); drag(first, 0.2, 0.01); expect(first.page).toBe(1);
  const last = book(4); drag(last, 0.8, 0.1); expect(last.page).toBe(4); drag(last, 0.76, 0.99); expect(last.page).toBe(3);
});

test('read and select: text is still the text\'s; a flick over it goes the way of the finger', () => {
  const s = book(2, 105, 'select'); expect(drag(s, 0.5, 0.9, { over: 'text' })).toEqual({ log: [], first: 'leave' });
  const slow = book(2, 105, 'read'); expect(drag(slow, 0.4, 0.6, { over: 'text', ms: 1500 }).log).toEqual([]);
  const flick = book(2, 105, 'read'); expect(drag(flick, 0.4, 0.95, { over: 'text', ms: 200 }).log).toEqual(['backward']);
  const link = book(); expect(drag(link, 0.5, 0.95, { over: 'control' })).toEqual({ log: ['backward'], first: 'wait' });
});

test('the previous page comes under the finger by the time it is let go', () => {
  for (const x of [0.1, 0.4, 0.6]) {
    const b = book(); b.touch({ type: 'down', id: 1, x: x * W, y: 250, t: 0 });
    let t = 0; for (; t < 900; ) { t += 10; b.touch({ type: 'move', id: 1, x: (x + (0.92 - x) * Math.min(1, t / 600)) * W, y: 250, t }); b.advance(t); }
    const p = b.section!.points; expect(Math.abs(p[p.length - 2] - 0.92 * W), `from ${x}`).toBeLessThan(0.1 * W);
  }
});

test('one finger at a time: a second one while the first has not said which way is left alone', () => {
  const b = book(); expect(b.touch({ type: 'down', id: 1, x: 200, y: 250, t: 0 })).toBe('take');
  expect(b.touch({ type: 'down', id: 2, x: 380, y: 250, t: 20 })).toBe('leave');
  expect(b.touch({ type: 'move', id: 1, x: 180, y: 250, t: 40 })).toBe('take'); expect(b.turning).toBe(true);
});
