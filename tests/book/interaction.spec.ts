import { test, expect } from '@playwright/test';
import { createBook, type Book, type Interaction, type Over, type PointerKind } from '../../packages/le-pli/src/book';

const PAGE = { width: 400, height: 600 };
function book(interaction: Interaction = 'turn', page = 0): Book {
  const b = createBook({ papers: Array(6).fill(undefined), interaction }); b.setPageSize(PAGE); if (page) b.setPage(page); return b;
}
function listen(b: Book): string[] {
  const log: string[] = [];
  b.onturnstart = d => log.push(`start ${d.direction}`);
  b.onpagechange = d => log.push(`page ${d.page}`);
  return log;
}
/** A finger from x0 to x1 (y 300) at `speed` page widths per second; returns every answer, then lets go and runs on. */
function stroke(b: Book, x0: number, x1: number, o: { speed?: number; over?: Over; pointer?: PointerKind; lift?: boolean } = {}): string[] {
  const speed = o.speed ?? 1, ms = (Math.abs(x1 - x0) / PAGE.width / speed) * 1000, n = Math.max(2, Math.round(ms / 8));
  let t = 1000; const answers = [b.touch({ type: 'down', id: 1, x: x0, y: 300, t, over: o.over, pointer: o.pointer })];
  for (let i = 1; i <= n; i++) { t += ms / n; answers.push(b.touch({ type: 'move', id: 1, x: x0 + ((x1 - x0) * i) / n, y: 300, t })); b.advance(t); }
  if (o.lift !== false) {
    answers.push(b.touch({ type: 'up', id: 1, x: x1, y: 300, t }));
    for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); }
  }
  return [...new Set(answers)];
}

test('turn: a down takes at once', () => {
  const b = book(), log = listen(b);
  expect(stroke(b, 360, -300)[0]).toBe('take');
  expect(log).toEqual(['start forward', 'page 1']);
});

test('a tap on a control waits and is left', () => {
  const b = book(), log = listen(b);
  expect(b.touch({ type: 'down', id: 1, x: 200, y: 300, t: 0, over: 'control' })).toBe('wait');
  expect(b.touch({ type: 'up', id: 1, x: 200, y: 300, t: 80 })).toBe('leave');
  expect(log).toEqual([]);
});

test('a drag from a control turns', () => {
  const b = book(), log = listen(b);
  const answers = stroke(b, 200, -300, { over: 'control' });
  expect(answers.slice(0, 2)).toEqual(['wait', 'take']);
  expect(log).toEqual(['start forward', 'page 1']);
});

test('read: a slow move from text is left', () => {
  const b = book('read'), log = listen(b);
  expect(stroke(b, 300, 100, { over: 'text', speed: 0.3 })).toEqual(['wait', 'leave']);
  expect(log).toEqual([]);
  expect(b.page).toBe(0);
});

test('read: a flick from text turns from where it came down', () => {
  const b = book('read'), log = listen(b);
  let first = NaN; b.onturnstart = () => { first = b.mesh.positions[0]; log.push('start'); };
  expect(stroke(b, 300, -300, { over: 'text', speed: 1.6 }).slice(0, 2)).toEqual(['wait', 'take']);
  expect(b.page).toBe(1);
  expect(log[0]).toBe('start');
});

test('read: a mouse turns as in turn', () => {
  const b = book('read');
  expect(stroke(b, 300, -300, { over: 'text', pointer: 'mouse', speed: 0.3 })[0]).toBe('take');
  expect(b.page).toBe(1);
});

test('read: blank takes at once', () => {
  const b = book('read');
  expect(stroke(b, 300, -300, { over: 'blank' })[0]).toBe('take');
});

test('select: only the grab zone takes', () => {
  const b = book('select');
  expect(stroke(b, 200, -300, { over: 'text' })).toEqual(['leave']);
  expect(b.page).toBe(0);
  expect(stroke(b, 390, -300, { over: 'text' })[0]).toBe('take');
  expect(b.page).toBe(1);
  // Spread 1: the left page's outer 10 px turns back.
  expect(stroke(b, -390, 300, { over: 'text' })[0]).toBe('take');
  expect(b.page).toBe(0);
});

test('the grab zone is max(48, 12%)', () => {
  const b = book(); b.setPage(1);
  expect(b.grabZone()).toEqual({ left: [-400, -352], right: [352, 400] });
  b.setPageSize({ width: 300, height: 450 });
  expect(b.grabZone()).toEqual({ left: [-300, -252], right: [252, 300] });
  b.setPageSize({ width: 600, height: 900 });
  expect(b.grabZone().right).toEqual([528, 600]);
});

test('setGrab overrides it', () => {
  const b = book(); b.setGrab(20);
  expect(b.grabZone().right).toEqual([380, 400]);
  b.setGrab(null);
  expect(b.grabZone().right).toEqual([352, 400]);
});

test('a touch let go stays let go', () => {
  const b = book('read');
  expect(stroke(b, 300, 250, { over: 'text', speed: 0.2, lift: false })).toEqual(['wait', 'leave']);
  let t = 5000;
  for (let i = 1; i <= 20; i++) { t += 8; expect(b.touch({ type: 'move', id: 1, x: 250 - 30 * i, y: 300, t })).toBe('leave'); b.advance(t); }
  expect(b.turning).toBe(false);
  b.touch({ type: 'up', id: 1, x: -350, y: 300, t: t + 8 });
  expect(stroke(b, 300, -300, { over: 'blank' })[0]).toBe('take'); // the next touch is a new one
});

test('changing the mode drops a waiting touch', () => {
  const b = book('turn');
  expect(b.touch({ type: 'down', id: 1, x: 200, y: 300, t: 0, over: 'control' })).toBe('wait');
  b.setInteraction('select');
  expect(b.interaction).toBe('select');
  expect(b.touch({ type: 'move', id: 1, x: 0, y: 300, t: 40 })).toBe('leave');
  expect(b.turning).toBe(false);
});

test('a new down with the id of a touch still waiting starts afresh', () => {
  const b = book('read');
  // A waiting touch whose up never came (dragged off the book, taken by a popup) …
  expect(b.touch({ type: 'down', id: 1, x: 200, y: 300, t: 0, over: 'text' })).toBe('wait');
  // … then the same mouse comes down on a blank margin: that is a new touch, and it turns.
  expect(b.touch({ type: 'down', id: 1, x: 380, y: 300, t: 4000, over: 'blank' })).toBe('take');
});
