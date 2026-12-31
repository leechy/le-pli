import { test, expect } from '@playwright/test';
import { createBook, type Book } from '../../packages/le-pli/src/book';
import { createJump, jumpLeaves } from '../../packages/le-pli/src/book/jump';

const W = 400, H = 560;
function make(count: number, o: object = {}): Book { const b = createBook({ papers: Array(count).fill(undefined), ...o }); b.setPageSize({ width: W, height: H }); return b; }
/** Plays until the book is at rest; `each` sees every frame. Returns how long it took. */
function play(b: Book, from = 0, each?: (t: number) => void): number { let t = from; while (b.turning && t < from + 8000) { t += 8; b.advance(t); each?.(t); } expect(b.turning).toBe(false); return t - from; }

test('of a few leaves all are shown; of many the first two, the last, and some between', () => {
  expect(jumpLeaves(1)).toEqual([0]); expect(jumpLeaves(5)).toEqual([0, 1, 2, 3, 4]);
  for (const n of [12, 13, 14, 50, 300]) { const l = jumpLeaves(n); expect(l.length).toBe(12); expect(l.slice(0, 2)).toEqual([0, 1]); expect(l.at(-1)).toBe(n - 1); for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]); }
});

for (const display of ['spread', 'single'] as const) for (const opening of display === 'single' ? [105, 180] : [180]) {
  test(`${display} ${opening}: a jump there and back, however far, in about a second`, () => {
    const b = make(300, { display, opening, page: 3 }); const seen: unknown[] = []; b.onpagechange = d => seen.push(d); let ended = 0; b.onturnend = d => { ended++; expect(d.turned).toBe(true); };
    expect(b.goToPage(201, 0)).toBe(true); expect(b.turning).toBe(true); expect(b.page).toBe(3);
    let most = 0; const took = play(b, 0, () => { most = Math.max(most, b.frame().trailing?.length ?? 0); });
    expect(took).toBeGreaterThan(900); expect(took).toBeLessThan(1500); expect(most).toBeGreaterThan(3); expect(most).toBeLessThanOrEqual(12);
    expect(b.page).toBe(201); expect(b.goToPage(3, 5000)).toBe(true); play(b, 5000); expect(b.page).toBe(3);
    expect(seen).toEqual([{ page: 201, previous: 3, reason: 'jump' }, { page: 3, previous: 201, reason: 'jump' }]); expect(ended).toBe(2);
  });
}

test('it starts from what lies open and ends with what will: nothing changes at either end', () => {
  for (const [display, opening] of [['spread', 180], ['single', 105]] as const) for (const [from, to] of [[3, 101], [101, 3], [0, 199], [199, 0], [5, 7], [7, 5]]) {
    const b = make(200, { display, opening, page: from }), rest = b.frame(); b.goToPage(to, 0);
    const pages = (f: ReturnType<Book['frame']>) => [f.left, f.under, f.standing];
    expect(pages(b.frame()), `${display} ${from}→${to}`).toEqual(pages(rest));
    let last = b.frame(); play(b, 0, () => { if (b.turning) last = structuredClone(b.frame()); });
    const end = b.frame(), forward = to > from;
    // The side the leaves left already shows what will lie there; the other is covered by the last leaf until it is down.
    if (display === 'spread') expect(forward ? last.under : last.left).toBe(forward ? end.under : end.left);
    else expect(forward ? last.under : last.standing).toBe(forward ? end.under : end.standing);
  }
});

test('the leaves are never the same twice, unless the finger says where', () => {
  const at = (finger?: { x: number; y: number }, bend?: number) => { const b = make(100, { page: 1 }); b.goToPage(51, 0, { finger, bend }); b.advance(300); return Array.from(b.frame().trailing![0].mesh.positions); };
  expect(at()).not.toEqual(at());
  // Held at the bottom, the top comes away sooner; held at the top, the bottom.
  const leaf = (y: number) => { const j = createJump({ leaves: [{ front: 0, back: 1, hard: false }], forward: true, angle: Math.PI, page: { width: W, height: H }, bend: 1, finger: { x: 0.9, y } }); j.at(j.total * 0.5); const { positions: p, cols, rows } = j.flying[0].mesh; return p[(cols - 1) * 3] - p[(rows * cols - 1) * 3]; };
  expect(leaf(1)).toBeLessThan(-10); expect(leaf(0)).toBeGreaterThan(10);
});

test('bend 0 is a stiff leaf; the paper is never stretched', () => {
  for (const bend of [0, 0.6, 1.2]) { const j = createJump({ leaves: [{ front: 0, back: 1, hard: false }], forward: true, angle: Math.PI, page: { width: W, height: H }, bend });
    j.at(j.total * 0.4); const { positions: p, cols } = j.flying[0].mesh; let length = 0; for (let c = 1; c < cols; c++) length += Math.hypot(p[c * 3] - p[c * 3 - 3], p[c * 3 + 2] - p[c * 3 - 1]);
    expect(Math.abs(length - W)).toBeLessThan(3); const chord = Math.hypot(p[(cols - 1) * 3], p[(cols - 1) * 3 + 2]); if (bend === 0) expect(chord).toBeGreaterThan(W - 3); else expect(chord).toBeLessThan(W - 1); }
});

test('a cover turns as a board, and no paper goes through it', () => {
  const papers: (string | undefined)[] = Array(60).fill(undefined); papers[0] = papers[59] = 'hard';
  for (const [from, to] of [[0, 59], [59, 0]]) {
    const b = createBook({ papers, page: from }); b.setPageSize({ width: W, height: H }); b.goToPage(to, 0);
    let boards = 0;
    play(b, 0, () => { const f = b.frame().trailing ?? []; const angle = (m: Float32Array, c: number) => Math.atan2(m[c * 3 + 2], m[c * 3]);
      const board = f.find(l => papers[l.front] === 'hard' || (l.back !== null && papers[l.back] === 'hard')); if (!board) return; boards++;
      const a = angle(board.mesh.positions, 40); expect(Math.abs(angle(board.mesh.positions, 20) - a)).toBeLessThan(0.05);
      // Leaves of higher number lie to the right: their paper is at a smaller angle than a board of a lower number, all along.
      for (const l of f) if (l !== board) for (const c of [10, 25, 40]) { const d = angle(l.mesh.positions, c) - a; expect((l.front > board.front ? -d : d), `${from}→${to} leaf ${l.front}`).toBeGreaterThan(-0.06); } });
    expect(boards).toBeGreaterThan(20); expect(b.page).toBe(to);
  }
});

test('to where it is already, or past the ends', () => {
  const b = make(20, { page: 3 }); expect(b.goToPage(3, 0)).toBe(false); expect(b.turning).toBe(false);
  expect(b.goToPage(999, 0)).toBe(true); play(b); expect(b.page).toBe(19); expect(b.goToPage(NaN, 0)).toBe(false);
  expect(b.goToPage(-5, 0)).toBe(true); play(b); expect(b.page).toBe(0);
  // The other page of the open spread: nothing to turn, the page is simply set.
  b.setPage(3); expect(b.goToPage(4, 0)).toBe(true); expect(b.turning).toBe(false); expect(b.page).toBe(4);
  const none = createBook({ papers: [] }); expect(none.goToPage(1, 0)).toBe(false);
});

test('asked again on the way, it goes there next; the last one asked for counts', () => {
  const b = make(100, { page: 1 }); b.goToPage(51, 0); b.advance(200); expect(b.goToPage(21, 200)).toBe(true); expect(b.goToPage(31, 210)).toBe(true);
  const pages: number[] = []; b.onpagechange = d => pages.push(d.page); play(b, 200); expect(pages).toEqual([51, 31]);
});

test('a page in the air comes down first; one in the hand keeps the book', () => {
  const b = make(100, { page: 1 }); b.flip('forward', 0); b.advance(100); expect(b.goToPage(51, 100)).toBe(true); const pages: number[] = []; b.onpagechange = d => pages.push(d.page); play(b, 100); expect(pages).toEqual([3, 51]);
  b.touch({ type: 'down', id: 1, x: 380, y: 200, t: 0 }); b.touch({ type: 'move', id: 1, x: 300, y: 200, t: 20 }); expect(b.goToPage(1, 30)).toBe(false);
});

test('a touch on the way is nobody\'s; what interrupts a jump finds the book there already', () => {
  const b = make(100, { page: 1, tapToTurn: true }); b.goToPage(51, 0); b.advance(100);
  expect(b.touch({ type: 'down', id: 1, x: 300, y: 200, t: 110 })).toBe('leave'); expect(b.touch({ type: 'up', id: 1, x: 300, y: 200, t: 150 })).toBe('leave'); expect(b.flip('forward', 160)).toBe(false);
  b.setPageSize({ width: 300, height: 400 }); expect(b.turning).toBe(false); expect(b.page).toBe(51);
  b.goToPage(11, 0); b.setPage(71); expect(b.page).toBe(71); expect(b.turning).toBe(false);
});

test('a page glued to its cover is not one of the leaves', () => {
  const papers: (string | undefined)[] = Array(12).fill(undefined); papers[0] = papers[11] = 'hard'; const pasted = papers.map((_, i) => i === 1 || i === 10);
  const b = createBook({ papers, pasted, display: 'single', opening: 105 }); b.setPageSize({ width: W, height: H }); const fronts = new Set<number>();
  b.goToPage(11, 0); play(b, 0, () => { for (const l of b.frame().trailing ?? []) { fronts.add(l.front); if (l.front === 0) expect(l.back).toBe(1); } });
  expect([...fronts].sort((x, y) => x - y)).toEqual([0, 2, 3, 4, 5, 6, 7, 8, 9]); expect(b.page).toBe(10); // (the back cover is no page to stop at)
});

test('needs(): the pages around the open one, and on a jump those that will be seen, in that order', () => {
  const b = make(300, { page: 101 }); const rest = b.needs();
  expect(rest.length).toBeLessThanOrEqual(12); expect(rest.slice(0, 2).sort()).toEqual([101, 102]); for (const p of [99, 100, 103, 104, 105, 106]) expect(rest).toContain(p);
  b.goToPage(201, 0); const jump = b.needs(); expect(jump.length).toBeLessThan(45); expect(new Set(jump).size).toBe(jump.length);
  for (const p of [101, 102, 103, 104, 201, 202]) expect(jump).toContain(p); expect(jump.indexOf(201)).toBeLessThan(14);
  const seen = new Set<number>(); play(b, 0, () => { const f = b.frame(); for (const p of [f.left, f.under, ...(f.trailing ?? []).flatMap(l => [l.front, l.back])]) if (p !== null) seen.add(p); });
  for (const p of seen) expect(jump).toContain(p);
  expect(make(3).needs().sort()).toEqual([0, 1, 2]);
});

test('when a turn or a jump is said to be over, the book is there already', () => {
  const b = make(20, { page: 1 }), seen: unknown[] = []; b.onturnend = () => seen.push([b.page, b.frame().left]); b.onpagechange = d => seen.push(d.page);
  b.flip('forward', 0); play(b); b.goToPage(19, 5000); play(b, 5000); b.goToPage(0, 9000); play(b, 9000);
  expect(seen).toEqual([[3, 3], 3, [19, 19], 19, [0, null], 0]);
});
