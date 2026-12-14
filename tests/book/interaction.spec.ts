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

test('read: a mouse reads too', () => {
  const b = book('read');
  expect(stroke(b, 300, 100, { over: 'text', pointer: 'mouse', speed: 0.3 })).toEqual(['wait', 'leave']);
  expect(b.page).toBe(0);
});

test('read: blank takes at once', () => {
  const b = book('read');
  expect(stroke(b, 300, -300, { over: 'blank' })[0]).toBe('take');
});

test('select: the grab zone and blank space take, text does not', () => {
  const b = book('select');
  expect(stroke(b, 200, -300, { over: 'text' })).toEqual(['leave']);
  expect(b.page).toBe(0);
  expect(stroke(b, 200, -300, { over: 'blank' })[0]).toBe('take');
  expect(b.page).toBe(1);
  expect(stroke(b, 390, -300, { over: 'blank' })[0]).toBe('take'); // the grab zone
  expect(b.page).toBe(3);
  // Spread 2: the left page's outer 10 px turns back.
  expect(stroke(b, -390, 300, { over: 'blank' })[0]).toBe('take');
  expect(b.page).toBe(1);
});

test('text comes first, even in the grab zone (but in turn)', () => {
  expect(stroke(book('select'), 390, -300, { over: 'text' })).toEqual(['leave']);
  expect(stroke(book('read'), 390, 330, { over: 'text', speed: 0.3 })).toEqual(['wait', 'leave']);
  const b = book('turn'); stroke(b, 390, -300, { over: 'text' });
  expect(b.page).toBe(1);
});

test('a touch beside the pages takes the leaf on that side, in every mode', () => {
  for (const mode of ['turn', 'read', 'select'] as const) {
    const b = book(mode, 2);
    expect(stroke(b, 440, -300, { pointer: 'mouse' })[0], mode).toBe('take'); // right of the right page
    expect(b.page, mode).toBe(3);
    expect(stroke(b, -440, 300, { pointer: 'mouse' })[0], mode).toBe('take'); // left of the left page
    expect(b.page, mode).toBe(1);
  }
});

test('a touch above or below the pages takes the leaf on its side', () => {
  const b = book('select', 2);
  const at = (x: number, y: number, x1: number) => {
    b.touch({ type: 'down', id: 1, x, y, t: 1000 });
    let t = 1000;
    for (let i = 1; i <= 40; i++) { t += 8; b.touch({ type: 'move', id: 1, x: x + ((x1 - x) * i) / 40, y, t }); b.advance(t); }
    b.touch({ type: 'up', id: 1, x: x1, y, t });
    for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); }
  };
  at(300, -20, -300); expect(b.page).toBe(3);  // above the right page
  at(-300, 640, 300); expect(b.page).toBe(1);  // below the left page
});

test('single display: beside the page, left turns back and right forward', () => {
  const b = createBook({ papers: Array(6).fill(undefined), display: 'single', page: 2, interaction: 'select' }); b.setPageSize(PAGE);
  expect(stroke(b, -40, 300, { pointer: 'mouse' })[0]).toBe('take');
  expect(b.page).toBe(1);
  expect(stroke(b, 440, -300, { pointer: 'mouse' })[0]).toBe('take');
  expect(b.page).toBe(2);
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

/** A tap: down and up at once, then time runs until the book is still. */
function tap(b: Book, x: number, over: Over = 'blank'): string[] {
  const answers = [b.touch({ type: 'down', id: 1, x, y: 300, t: 1000, over }), b.touch({ type: 'up', id: 1, x, y: 300, t: 1080 })];
  let t = 1080; for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); }
  return answers;
}

test('a tap does not turn unless tapToTurn is on', () => {
  const b = book(), log = listen(b);
  expect(b.tapToTurn).toBe(false);
  tap(b, 200);
  expect(b.page).toBe(0);
  expect(log).toEqual(['start forward']); // the leaf was taken and went back
});

test('a tap on blank space turns the page', () => {
  const b = book(), log: string[] = []; b.setTapToTurn(true);
  b.onturnstart = d => log.push(`start ${d.direction}`); b.onturnend = d => log.push(`end ${d.turned}`); b.onpagechange = d => log.push(`page ${d.page}`);
  tap(b, 200);
  expect(b.page).toBe(1);
  expect(log).toEqual(['start forward', 'end true', 'page 1']);
});

test('a tap on the left page turns back', () => {
  const b = book('turn', 3); b.setTapToTurn(true);
  tap(b, -200);
  expect(b.page).toBe(1);
});

test('a tap on text does not turn, in any mode', () => {
  for (const mode of ['turn', 'read', 'select'] as const) {
    const b = book(mode); b.setTapToTurn(true); tap(b, 200, 'text');
    expect(b.page, mode).toBe(0);
  }
});

test('a tap turns in read and select too', () => {
  for (const mode of ['read', 'select'] as const) { const b = book(mode); b.setTapToTurn(true); tap(b, 200); expect(b.page, mode).toBe(1); }
});

test('flip turns without a finger, and not past the ends', () => {
  const b = book();
  expect(b.flip('backward', 0)).toBe(false); // nothing before the first page
  expect(b.flip('forward', 0)).toBe(true);
  for (let t = 0; t < 5000 && b.turning; t += 16) b.advance(t);
  expect(b.page).toBe(1);
  expect(b.flip('backward', 6000)).toBe(true);
  for (let t = 6000; t < 11000 && b.turning; t += 16) b.advance(t);
  expect(b.page).toBe(0);
});

test('single display: flip and a tap on the back strip turn back', () => {
  const b = createBook({ papers: Array(6).fill(undefined), display: 'single', page: 2, tapToTurn: true }); b.setPageSize(PAGE);
  expect(b.flip('backward', 0)).toBe(true);
  for (let t = 0; t < 5000 && b.turning; t += 16) b.advance(t);
  expect(b.page).toBe(1);
  tap(b, 20);
  expect(b.page).toBe(0);
  tap(b, 200);
  expect(b.page).toBe(1);
});

test('a page turning on its own (flip) is caught by a finger and can be taken back', () => {
  const b = book(), log = listen(b);
  b.flip('forward', 0);
  let t = 0; for (; t < 200; t += 8) b.advance(t);
  expect(b.touch({ type: 'down', id: 5, x: 200, y: 300, t })).toBe('take');
  for (let i = 1; i <= 40; i++) { t += 8; b.touch({ type: 'move', id: 5, x: 200 + i * 4, y: 300, t }); b.advance(t); }
  expect(b.turning).toBe(true);
  b.touch({ type: 'up', id: 5, x: 360, y: 300, t });
  for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); }
  expect(b.page).toBe(0);
  expect(log).toEqual(['start forward']); // one turn, caught and brought back
});

test('a page let go is caught by the next finger before it lands', () => {
  const b = book();
  let t = 1000;
  b.touch({ type: 'down', id: 1, x: 380, y: 300, t });
  for (let i = 1; i <= 40; i++) { t += 8; b.touch({ type: 'move', id: 1, x: 380 - i * 9, y: 300, t }); b.advance(t); }
  b.touch({ type: 'up', id: 1, x: 20, y: 300, t });
  for (let i = 0; i < 6; i++) { t += 16; b.advance(t); }
  expect(b.turning).toBe(true);
  expect(b.touch({ type: 'down', id: 2, x: 60, y: 300, t })).toBe('take');
  for (let i = 1; i <= 40; i++) { t += 8; b.touch({ type: 'move', id: 2, x: 60 + i * 8, y: 300, t }); b.advance(t); }
  b.touch({ type: 'up', id: 2, x: 380, y: 300, t });
  for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); }
  expect(b.page).toBe(0);
});
