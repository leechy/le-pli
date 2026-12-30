import { test, expect } from '@playwright/test';
import { createBook, type Book } from '../../packages/le-pli/src/book';
import { checksum } from '../../packages/le-pli/src/paper';

const PAGE = { width: 400, height: 600 };
const six = (papers: (string | undefined)[] = Array(6).fill(undefined)): Book => { const b = createBook({ papers }); b.setPageSize(PAGE); return b; };

/** Records the book's events in order. */
function listen(b: Book): string[] {
  const log: string[] = [];
  b.onturnstart = d => log.push(`start ${d.direction} ${d.leaf}`);
  b.onturnend = d => log.push(`end ${d.direction} ${d.leaf} ${d.turned}`);
  b.onpagechange = d => log.push(`page ${d.previous}>${d.page} ${d.reason}`);
  return log;
}

/** A finger from (x0, y) to (x1, y) over `ms`, let go, then time runs until the leaf rests. Returns the clock. */
function drag(b: Book, x0: number, x1: number, ms: number, o: { y?: number; at?: number; each?: (b: Book) => void } = {}): number {
  const y = o.y ?? 300, n = Math.max(2, Math.round(ms / 8));
  let t = o.at ?? 1000;
  b.touch({ type: 'down', id: 1, x: x0, y, t });
  for (let i = 1; i <= n; i++) { t += 8; b.touch({ type: 'move', id: 1, x: x0 + ((x1 - x0) * i) / n, y, t }); b.advance(t); o.each?.(b); }
  b.touch({ type: 'up', id: 1, x: x1, y, t });
  for (let i = 0; i < 1000 && b.turning; i++) { t += 16; b.advance(t); o.each?.(b); }
  return t;
}

test('a drag from the right page turns forward', () => {
  const b = six(), log = listen(b);
  drag(b, 360, -300, 500);
  expect(b.turning).toBe(false);
  expect(b.page).toBe(1);
  expect(log).toEqual(['start forward 0', 'end forward 0 true', 'page 0>1 turn']);
  expect(b.frame()).toEqual({ left: 1, under: 2, sheet: null });
});

test('a drag from the left page turns backward', () => {
  const b = six(); b.setPage(3);
  const log = listen(b);
  let mirrored = false;
  drag(b, -360, 300, 500, { each: x => { const s = x.frame().sheet; if (s) { mirrored ||= s.mirror; expect(s).toMatchObject({ front: 3, back: 2 }); } } });
  expect(mirrored).toBe(true);
  expect(b.page).toBe(1);
  expect(log).toEqual(['start backward 1', 'end backward 1 true', 'page 3>1 turn']);
});

test('a short drag puts the leaf back', () => {
  const b = six(), log = listen(b);
  drag(b, 380, 330, 200);
  expect(b.page).toBe(0);
  expect(log).toEqual(['start forward 0', 'end forward 0 false']);
});

test('setPage keeps the value as set', () => {
  const b = six(), log = listen(b);
  b.setPage(4);
  expect(b.page).toBe(4);
  expect(b.frame()).toEqual({ left: 3, under: 4, sheet: null });
  expect(log).toEqual(['page 0>4 set']);
  drag(b, 360, -300, 500);
  expect(b.page).toBe(5);
});

test('setPage is clamped', () => {
  const b = six();
  b.setPage(40); expect(b.page).toBe(5);
  b.setPage(-3); expect(b.page).toBe(0);
});

test('changing the pages cancels a turn', () => {
  const b = six(); b.setPage(5);
  const log = listen(b);
  b.touch({ type: 'down', id: 1, x: -380, y: 300, t: 0 });
  for (let t = 8; t < 200; t += 8) { b.touch({ type: 'move', id: 1, x: -380 + t, y: 300, t }); b.advance(t); }
  expect(b.turning).toBe(true);
  b.setPages([undefined, undefined, undefined]);
  expect(b.turning).toBe(false);
  expect(b.page).toBe(2);
  expect(log).toEqual(['start backward 2', 'end backward 2 false', 'page 5>2 set']);
  b.touch({ type: 'move', id: 1, x: 0, y: 300, t: 300 }); b.touch({ type: 'up', id: 1, x: 0, y: 300, t: 310 }); b.advance(400);
  expect(b.turning).toBe(false); // the finger of the cancelled turn starts nothing
});

test('nothing to grab', () => {
  const none = createBook({ papers: [] }); none.setPageSize(PAGE);
  none.touch({ type: 'down', id: 1, x: 200, y: 300, t: 0 }); expect(none.turning).toBe(false);
  const b = six();
  b.touch({ type: 'down', id: 1, x: -200, y: 300, t: 0 }); expect(b.turning).toBe(false); // no left page at spread 0
  b.touch({ type: 'down', id: 2, x: -200, y: 700, t: 0 }); expect(b.turning).toBe(false); // below where no page is
  b.touch({ type: 'down', id: 3, x: -500, y: 300, t: 0 }); expect(b.turning).toBe(false); // left of no page
  const flat = createBook({ papers: [undefined, undefined] });
  flat.touch({ type: 'down', id: 1, x: 0, y: 0, t: 0 }); expect(flat.turning).toBe(false); // no page size yet
});

test('single display turns one page at a time', () => {
  const b = createBook({ papers: Array(5).fill(undefined), display: 'single', opening: 180 }); b.setPageSize(PAGE);
  const log = listen(b);
  drag(b, 360, -300, 500);
  expect(b.page).toBe(1);
  expect(b.frame()).toEqual({ left: null, under: 1, sheet: null });
  drag(b, 30, 420, 500);
  expect(b.page).toBe(0);
  expect(log).toEqual(['start forward 0', 'end forward 0 true', 'page 0>1 turn', 'start backward 0', 'end backward 0 true', 'page 1>0 turn']);
  b.setPage(4);
  b.touch({ type: 'down', id: 1, x: 300, y: 300, t: 0 }); expect(b.turning).toBe(false); // the last page has nothing after it
});

test('a hard leaf uses the board model', () => {
  const b = six(['hard', undefined, undefined, undefined, undefined, undefined]);
  let worst = 0, seen = 0;
  drag(b, 360, -300, 500, { each: x => {
    if (!x.frame().sheet) return;
    seen++;
    const { cols, rows, positions: p } = x.mesh;
    for (let r = 0; r < rows; r++) {
      const e = (r * cols + cols - 1) * 3;
      for (let c = 0; c < cols; c++) { const i = (r * cols + c) * 3, k = c / (cols - 1); worst = Math.max(worst, Math.hypot(p[i] - p[e] * k, p[i + 2] - p[e + 2] * k)); }
    }
  } });
  expect(seen).toBeGreaterThan(10);
  expect(worst).toBeLessThan(1e-3);
  expect(b.page).toBe(1);
});

test('the same touches give the same mesh', () => {
  const sums = [six(), six()].map(b => { const at: string[] = []; drag(b, 300, 0, 300, { each: x => at.push(checksum(x.mesh.positions)) }); return at.join(); });
  expect(sums[0]).toBe(sums[1]);
});

test('an unknown paper falls back to the default', () => {
  const b = six(['velvet', undefined, undefined, undefined, undefined, undefined]);
  drag(b, 360, -300, 500);
  expect(b.page).toBe(1);
});

test('a finger of a cancelled turn that never lifted can turn again', () => {
  const b = six();
  b.touch({ type: 'down', id: 1, x: 380, y: 300, t: 0 });
  for (let t = 8; t < 100; t += 8) { b.touch({ type: 'move', id: 1, x: 380 - t, y: 300, t }); b.advance(t); }
  b.cancel(); // its `up` is lost (the element was moved, the context was lost)
  const at = drag(b, 360, -300, 500, { at: 2000 });
  expect(at).toBeGreaterThan(2000);
  expect(b.page).toBe(1);
});

test('the last page of an odd count does not turn', () => {
  const five = createBook({ papers: Array(5).fill(undefined) }); five.setPageSize(PAGE);
  five.setPage(4);
  five.touch({ type: 'down', id: 1, x: 300, y: 300, t: 0 });
  expect(five.turning).toBe(false);
  const one = createBook({ papers: [undefined] }); one.setPageSize(PAGE);
  one.touch({ type: 'down', id: 1, x: 300, y: 300, t: 0 });
  expect(one.turning).toBe(false);
  const six_ = six(); six_.setPage(5);
  six_.touch({ type: 'down', id: 1, x: -300, y: 300, t: 0 });
  expect(six_.turning).toBe(true); // backward from the last spread still works
});
