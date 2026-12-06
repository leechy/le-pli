import { test, expect } from '@playwright/test';
import { STEP, defaults, models, pointersAt, run, type TimedEvent } from '../../packages/le-pli/src/paper';

const sheet = { width: 600, height: 800 };
const fresh = () => { const m = models.curl(); m.reset(sheet, defaults(m)); return m; };

/** A straight drag of pointer `id` from a to b over `ms`, in `n` moves, ending with an up. */
function drag(a: [number, number], b: [number, number], ms: number, n = 30, id = 1): TimedEvent[] {
  const out: TimedEvent[] = [{ t: 0, id, type: 'down', x: a[0], y: a[1] }];
  for (let i = 1; i <= n; i++) out.push({ t: (ms * i) / n, id, type: 'move', x: a[0] + ((b[0] - a[0]) * i) / n, y: a[1] + ((b[1] - a[1]) * i) / n });
  out.push({ t: ms, id, type: 'up', x: b[0], y: b[1] });
  return out;
}
const isFlat = (m: ReturnType<typeof fresh>): boolean => {
  const { cols, rows, positions } = m.mesh;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    if (positions[i] !== Math.fround((c * 600) / (cols - 1)) || positions[i + 1] !== Math.fround((r * 800) / (rows - 1)) || positions[i + 2] !== 0) return false;
  }
  return true;
};

test('reset gives an exactly flat grid', () => {
  const m = fresh();
  expect([m.mesh.cols, m.mesh.rows]).toEqual([41, 57]);
  expect(isFlat(m)).toBe(true);
  expect(m.settled).toBeNull();
});

test('the spine column never moves', () => {
  const m = fresh(), events = drag([580, 700], [60, 640], 300), { cols, rows } = m.mesh;
  for (let n = 1; n <= 200; n++) {
    m.step(STEP, pointersAt(events, (n * 1000) / 120));
    for (let r = 0; r < rows; r++) {
      const i = r * cols * 3;
      expect([m.mesh.positions[i], m.mesh.positions[i + 1], m.mesh.positions[i + 2]]).toEqual([0, Math.fround((r * 800) / (rows - 1)), 0]);
    }
  }
});

test('drag from the right edge past the middle flips', () => {
  expect(run(fresh(), sheet, defaults(fresh()), drag([580, 700], [60, 640], 300)).settled).toBe('flipped');
});

test('a 40 px drag that comes back returns and ends flat', () => {
  const m = fresh(), there = drag([580, 700], [540, 700], 200, 10).slice(0, -1);
  const back = drag([540, 700], [580, 700], 200, 10).slice(1).map(e => ({ ...e, t: e.t + 200 }));
  expect(run(m, sheet, defaults(m), [...there, ...back]).settled).toBe('returned');
  expect(isFlat(m)).toBe(true);
});

test('a slow drag released before the middle returns', () => {
  expect(run(fresh(), sheet, defaults(fresh()), drag([580, 700], [420, 700], 1500)).settled).toBe('returned');
});

test('a fast short flick flips by speed', () => {
  expect(run(fresh(), sheet, defaults(fresh()), drag([580, 700], [430, 690], 60, 6)).settled).toBe('flipped');
});

test('tap without movement returns, with no NaN', () => {
  const m = fresh(), r = run(m, sheet, defaults(m), [{ t: 0, id: 1, type: 'down', x: 300, y: 400 }, { t: 0, id: 1, type: 'up', x: 300, y: 400 }]);
  expect(r.settled).toBe('returned');
  expect(m.mesh.positions.every(Number.isFinite)).toBe(true);
  expect(isFlat(m)).toBe(true);
});

test('a second finger does not break anything; the first one still drives', () => {
  const first = drag([580, 700], [60, 640], 300);
  const second: TimedEvent[] = [{ t: 100, id: 2, type: 'down', x: 300, y: 200 }, { t: 500, id: 2, type: 'up', x: 300, y: 200 }];
  const m = fresh(), r = run(m, sheet, defaults(m), [...first, ...second].sort((a, b) => a.t - b.t));
  expect(r.settled).toBe('flipped');
  expect(m.mesh.positions.every(Number.isFinite)).toBe(true);
});

test('deterministic: same gesture, same checksum and step count', () => {
  const events = drag([580, 700], [200, 600], 400), a = run(fresh(), sheet, defaults(fresh()), events), b = run(fresh(), sheet, defaults(fresh()), events);
  expect(a).toEqual(b);
  expect(a.checksum).toMatch(/^[0-9a-f]{8}$/);
});

test('a held page is not settled', () => {
  const m = fresh(), events = drag([580, 700], [300, 700], 300).slice(0, -1); // never released
  for (let n = 1; n <= 120; n++) m.step(STEP, pointersAt(events, (n * 1000) / 120));
  expect(m.settled).toBeNull();
});

test('the sheet is not stretched: a bent row keeps its length', () => {
  const m = fresh(), events = drag([580, 700], [300, 650], 300).slice(0, -1), { cols, positions } = m.mesh;
  for (let n = 1; n <= 60; n++) m.step(STEP, pointersAt(events, (n * 1000) / 120));
  let length = 0; // polyline length of the top row
  for (let c = 1; c < cols; c++) { const i = c * 3, j = i - 3; length += Math.hypot(positions[i] - positions[j], positions[i + 1] - positions[j + 1], positions[i + 2] - positions[j + 2]); }
  expect(Math.abs(length - 600)).toBeLessThan(6); // within 1%: chords of the arc are slightly shorter
});

// ---- found by the whole-branch review ----
const hold = (x: number, y: number, ms: number): TimedEvent[] => [{ t: 0, id: 1, type: 'down', x, y }, { t: ms, id: 1, type: 'up', x, y }];

test('a tap anywhere on the page returns, also on its left half', () => {
  for (const [x, y] of [[100, 400], [299, 400], [10, 10], [580, 700]]) expect(run(fresh(), sheet, defaults(fresh()), hold(x, y, 110)).settled).toBe('returned');
});

test('a grab on the left half dragged a little to the right returns', () => {
  expect(run(fresh(), sheet, defaults(fresh()), drag([200, 400], [230, 400], 300)).settled).toBe('returned');
});

test('grabbing the middle of the page does not snap the sheet over', () => {
  const m = fresh(), events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: 300, y: 400 }, { t: 10, id: 1, type: 'move', x: 299.99, y: 400 }];
  for (let n = 1; n <= 12; n++) m.step(STEP, pointersAt(events, (n * 1000) / 120));
  let lifted = 0, highest = 0;
  for (let i = 2; i < m.mesh.positions.length; i += 3) { if (m.mesh.positions[i] > 0) lifted++; highest = Math.max(highest, m.mesh.positions[i]); }
  expect(highest).toBeLessThan(2);
  expect(lifted).toBeLessThan(200);
});

test('a small movement gives a small change wherever the page is grabbed', () => {
  // One more pixel of finger travel never moves a vertex by more than a few pixels.
  for (const from of [[300, 400], [450, 200], [580, 700], [150, 600]] as [number, number][]) {
    const m = fresh(), events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: from[0], y: from[1] }];
    for (let i = 1; i <= 120; i++) events.push({ t: i * 8, id: 1, type: 'move', x: from[0] - i, y: from[1] });
    let before = Float32Array.from(m.mesh.positions), worst = 0;
    for (let n = 1; n <= 115; n++) {
      m.step(STEP, pointersAt(events, (n * 1000) / 120));
      for (let i = 0; i < before.length; i += 3) worst = Math.max(worst, Math.hypot(m.mesh.positions[i] - before[i], m.mesh.positions[i + 1] - before[i + 1], m.mesh.positions[i + 2] - before[i + 2]));
      before = Float32Array.from(m.mesh.positions);
    }
    expect(worst).toBeLessThan(12); // about one step's worth of finger travel (≈1 px) amplified by the curl, never a jump
  }
});

test('a long drag from the middle of the page still turns it', () => {
  expect(run(fresh(), sheet, defaults(fresh()), drag([300, 400], [20, 380], 400)).settled).toBe('flipped');
});
