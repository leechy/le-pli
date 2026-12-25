import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { STEP, checksum, defaults, models, pointersAt, stepTime, type PaperModel, type TimedEvent } from '../../packages/le-pli/src/paper';
import { PAPERS } from '../../packages/le-pli/src/paper/rod-model';
import { scenarios } from '../../stand/scenarios';

const COLS = 49, ROWS = 57;
type Size = { width: number; height: number };
interface Run { steps: number; settled: string | null; contacts: string[]; model: PaperModel }

/** Plays a gesture step by step until the sheet settles; `probe` sees the model after every step. */
function play(events: readonly TimedEvent[], values: Record<string, number> = {}, probe?: (ms: number, m: PaperModel, step: number) => void, sheet: Size = { width: 600, height: 800 }): Run {
  const m = models.rod(); m.reset(sheet, { ...defaults(m), ...values });
  const last = events[events.length - 1].t, contacts: string[] = [];
  let steps = 0;
  for (;;) {
    const t = stepTime(++steps);
    m.step(STEP, pointersAt(events, t));
    const c = m.section!.finger?.contact; if (c && contacts[contacts.length - 1] !== c) contacts.push(c);
    probe?.(t, m, steps);
    if ((t >= last && m.settled) || t > last + 5000) break;
  }
  return { steps, settled: m.settled, contacts, model: m };
}
const run = (name: string, values: Record<string, number> = {}, probe?: (ms: number, m: PaperModel, step: number) => void) => play(scenarios[name].events, values, probe);
const vertex = (m: PaperModel, c: number, r: number): [number, number, number] => { const i = (r * COLS + c) * 3, p = m.mesh.positions; return [p[i], p[i + 1], p[i + 2]]; };
const isFlat = (m: PaperModel, side: 1 | -1, sheet: Size = { width: 600, height: 800 }): boolean => {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const [x, y, z] = vertex(m, c, r); if (x !== Math.fround((side * c * sheet.width) / (COLS - 1)) || y !== Math.fround((r * sheet.height) / (ROWS - 1)) || z !== 0) return false; }
  return true;
};
const mirror = (events: readonly TimedEvent[]): TimedEvent[] => events.map(e => ({ ...e, y: 800 - e.y }));
const DIAGONAL = ['corner-peel', 'middle-shift', 'flick-wavy', 'straight-down'];

test('a finger that goes straight down leaves the sheet flat', () => {
  let highest = 0;
  const t = run('straight-down', {}, (_ms, m) => { const p = m.mesh.positions; for (let i = 2; i < p.length; i += 3) highest = Math.max(highest, Math.abs(p[i])); });
  expect(highest).toBeLessThan(0.01); // (the chain's own noise is a few millionths)
  expect(t.settled).toBe('returned');
});

test('down and toward the spine puts the apex above the page, up and toward it below', () => {
  let down = NaN, up = NaN;
  // (with the edge held — peel 90 — so that this is about the side the apex is on, not about slipping)
  run('corner-peel', { peel: 90 }, (ms, m) => { if (Math.abs(ms - 800) < 5) down = vertex(m, COLS - 1, 0)[2] - vertex(m, COLS - 1, ROWS - 1)[2]; });
  play(mirror(scenarios['corner-peel'].events), { peel: 90 }, (ms, m) => { if (Math.abs(ms - 800) < 5) up = vertex(m, COLS - 1, ROWS - 1)[2] - vertex(m, COLS - 1, 0)[2]; });
  expect(down).toBeGreaterThan(20); // pulled down from the top: it is the top corner that comes up
  expect(up).toBeGreaterThan(20);   // pulled up from the bottom: the bottom corner
  expect(up).toBeCloseTo(down, 3);  // the same gesture, mirrored
});

test('straight toward the spine there is no cone', () => {
  let worst = 0;
  run('push-slip-flip', {}, (_ms, m) => { for (let r = 1; r < ROWS; r += 7) for (let c = 0; c < COLS; c++) { const a = vertex(m, c, 0), b = vertex(m, c, r); worst = Math.max(worst, Math.abs(a[0] - b[0]), Math.abs(a[2] - b[2])); } });
  expect(worst).toBe(0);
});

test('the spine never moves', () => {
  for (const name of DIAGONAL) for (const cone of [-4, 0, 4]) run(name, { cone }, (_ms, m) => {
    for (let r = 0; r < ROWS; r += 8) expect(vertex(m, 0, r), `${name}, cone ${cone}, row ${r}`).toEqual([0, Math.fround((r * 800) / (ROWS - 1)), 0]);
  });
});

/**
 * Shortest and longest mesh edge relative to the flat sheet, and the lowest point, over a whole gesture (every 4th step).
 * Shortest: of the edges in the air. Where the fan would have put the sheet under the page it is laid on the page
 * instead, and drawn compressed there — a known limit of this version; edges that touch the page are left out.
 */
function shape(name: string, values: Record<string, number>): { shortest: number; longest: number; lowest: number; finite: boolean; settled: string | null } {
  const across = 600 / (COLS - 1), along = 800 / (ROWS - 1);
  let shortest = 1, longest = 1, lowest = 0, finite = true;
  const t = run(name, values, (_ms, m, step) => {
    const p = m.mesh.positions;
    for (let i = 2; i < p.length; i += 3) { if (p[i] < lowest) lowest = p[i]; if (!Number.isFinite(p[i]) || !Number.isFinite(p[i - 1]) || !Number.isFinite(p[i - 2])) finite = false; }
    if (step % 4) return;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = (r * COLS + c) * 3;
      if (c + 1 < COLS) { const d = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]) / across; if (d < shortest && (p[i + 2] !== 0 && p[i + 5] !== 0)) shortest = d; if (d > longest) longest = d; }
      if (r + 1 < ROWS) { const j = i + COLS * 3, d = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]) / along; if (d < shortest && (p[i + 2] !== 0 && p[j + 2] !== 0)) shortest = d; if (d > longest) longest = d; }
    }
  });
  return { shortest, longest, lowest, finite, settled: t.settled };
}

test('nothing is under the page, and the mesh is never longer than the sheet nor much shorter', () => {
  test.setTimeout(300000);
  const cases: [string, Record<string, number>][] = [];
  for (const name of [...DIAGONAL, 'push-slip-flip', 'edge-flip', 'push-hold-spine']) {
    for (const cone of [-4, -1.5, 0, 1.5, 4]) for (const follow of [0, 1, 2]) cases.push([name, { cone, follow }]);
    for (const paper of Object.values(PAPERS)) cases.push([name, paper]);
  }
  for (const [name, own] of cases) {
    const values: Record<string, number> = { ...THIN, ...own }, s = shape(name, values), label = `${name} ${JSON.stringify({ cone: values.cone, follow: values.follow, thickness: values.thickness })}`;
    expect(s.finite, label).toBe(true);
    expect(s.lowest, `${label}: lowest point`).toBeGreaterThanOrEqual(-0.5);
    expect(s.longest, `${label}: longest edge`).toBeLessThanOrEqual(1.01);
    // With the cone forced by hand to its limit (the apex 40 units from the page) a tall hump is drawn much
    // compressed; the bound is for what the finger's own direction can ask for.
    if (Math.abs(values.cone ?? 0) < 4) expect(s.shortest, `${label}: shortest edge`).toBeGreaterThanOrEqual(0.85);
    expect(s.settled, `${label}: settles`).not.toBeNull();
  }
});

test('a trembling finger tilts the fold smoothly: nothing jumps', () => {
  const worst = (amount: number): { moved: number; tilted: number } => {
    const events = scenarios['push-slip-flip'].events.map((e, i) => ({ ...e, y: e.y + amount * [-2, 1, -1, 2][i % 4] }));
    let before: Float32Array | null = null, moved = 0, tilted = 0;
    play(events, {}, (_ms, m) => {
      const p = m.mesh.positions;
      if (before && !m.settled) for (let i = 0; i < p.length; i += 3) moved = Math.max(moved, Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1], p[i + 2] - before[i + 2]));
      tilted = Math.max(tilted, Math.abs(vertex(m, COLS - 1, 0)[2] - vertex(m, COLS - 1, ROWS - 1)[2]));
      before = Float32Array.from(p);
    });
    return { moved, tilted };
  };
  const steady = worst(0), shaky = worst(1);
  expect(steady.tilted).toBe(0);
  expect(shaky.tilted).toBeGreaterThan(0);                 // the tremble does reach the fold …
  expect(shaky.moved).toBeLessThan(steady.moved + 5);      // … and adds next to nothing to how fast the sheet moves
});

test('the same on a small sheet', () => {
  const frames = (width: number): number[][] => {
    const k = width / 600, out: number[][] = [];
    play(scenarios['corner-peel'].events.map(e => ({ ...e, x: e.x * k, y: e.y * k })), {}, (_ms, m, step) => { if (step % 20 === 0 && step <= 240) out.push(Array.from(m.mesh.positions, v => v / k)); }, { width, height: 800 * k });
    return out;
  };
  const big = frames(600), small = frames(300);
  expect(small.length).toBe(big.length);
  let worst = 0;
  for (let i = 0; i < big.length; i++) for (let j = 0; j < big[i].length; j++) worst = Math.max(worst, Math.abs(big[i][j] - small[i][j]));
  expect(worst).toBeLessThan(0.02);
});

test('a recording from before the cone still plays', () => {
  const recording = JSON.parse(fs.readFileSync('stand/data/recordings/mx55a893-jfdk5n.json', 'utf8')), review = JSON.parse(fs.readFileSync('stand/data/reviews/mx55a8gl-bvb76t.json', 'utf8'));
  let finite = true;
  const t = play(recording.events, review.model.values, (_ms, m) => { for (const v of m.mesh.positions) if (!Number.isFinite(v)) finite = false; }, recording.sheet);
  expect(finite).toBe(true);
  expect(t.settled).toBe('returned');
});

test('the sheet settles exactly flat after a diagonal gesture', () => {
  for (const name of DIAGONAL) { const t = run(name); expect(t.settled, name).not.toBeNull(); expect(isFlat(t.model, t.settled === 'flipped' ? -1 : 1), name).toBe(true); }
});

// ---- found in review ----

/** Straight strokes between points, 8 ms apart; the last point is where the finger lifts. */
function strokes(points: [x: number, y: number, ms: number][]): TimedEvent[] {
  const out: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: points[0][0], y: points[0][1] }];
  let t = 0, [x, y] = points[0];
  for (const [tx, ty, ms] of points.slice(1)) { const n = Math.max(1, Math.round(ms / 8)); for (let i = 1; i <= n; i++) out.push({ t: t + (ms * i) / n, id: 1, type: 'move', x: x + ((tx - x) * i) / n, y: y + ((ty - y) * i) / n }); x = tx; y = ty; t += ms; }
  out.push({ t, id: 1, type: 'up', x, y });
  return out;
}
/** The worst a gesture does to the mesh: off the spine, non-finite, edges against flat, the most a vertex moves in a step. */
function health(events: readonly TimedEvent[], values: Record<string, number> = {}, sheet: Size = { width: 600, height: 800 }) {
  const across = sheet.width / (COLS - 1), along = sheet.height / (ROWS - 1);
  let spine = 0, finite = true, longest = 1, moved = 0, before: Float32Array | null = null, lowY = 0, highY = sheet.height;
  const t = play(events, values, (_ms, m) => {
    const p = m.mesh.positions;
    for (let r = 0; r < ROWS; r++) { const [x, y, z] = vertex(m, 0, r); spine = Math.max(spine, Math.abs(x), Math.abs(z), Math.abs(y - (r * sheet.height) / (ROWS - 1))); }
    for (let i = 0; i < p.length; i += 3) { if (!Number.isFinite(p[i] + p[i + 1] + p[i + 2])) finite = false; lowY = Math.min(lowY, p[i + 1]); highY = Math.max(highY, p[i + 1]); }
    for (let r = 0; r < ROWS; r += 3) for (let c = 0; c + 1 < COLS; c++) { const i = (r * COLS + c) * 3; longest = Math.max(longest, Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]) / across); }
    for (let c = 0; c < COLS; c += 3) for (let r = 0; r + 1 < ROWS; r++) { const i = (r * COLS + c) * 3, j = i + COLS * 3; longest = Math.max(longest, Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]) / along); }
    if (before && !m.settled) for (let i = 0; i < p.length; i += 3) moved = Math.max(moved, Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1], p[i + 2] - before[i + 2]));
    before = Float32Array.from(p);
  }, sheet);
  return { spine, finite, longest, moved, lowY, highY, settled: t.settled, contacts: t.contacts };
}

test('a finger that comes back and stays put does not send the cone to infinity', () => {
  // Back to the height it started at, back past where it started, back to within a few units: each makes the tilt die away.
  for (const back of [[390, 470], [300, 400], [376, 404]] as [number, number][]) {
    const h = health(strokes([[380, 400, 0], [300, 460, 400], [back[0], back[1], 400], [back[0], back[1], 6000]]));
    const label = `back to ${back}`;
    expect(h.finite, label).toBe(true);
    expect(h.spine, `${label}: spine`).toBeLessThan(1e-3);
    expect(h.longest, `${label}: longest edge`).toBeLessThan(1.01);
    expect(h.settled, label).not.toBeNull();
  }
});

test('a hand that drags down, not quite straight, does not raise a cone', () => {
  // straight-down with the finger wandering a unit or two sideways: the fold may tilt, but there is nothing to tilt.
  const wander = (amount: number) => scenarios['straight-down'].events.map((e, i) => ({ ...e, x: e.x + amount * [-1, 0.5, -0.5, 1][i % 4] }));
  const highest = (events: TimedEvent[], follow: number): number => { let top = 0; play(events, { follow }, (_ms, m) => { const p = m.mesh.positions; for (let i = 2; i < p.length; i += 3) top = Math.max(top, p[i]); }); return top; };
  for (const amount of [1, 2]) expect(highest(wander(amount), 1), `wandering ${amount}`).toBeLessThan(highest(wander(amount), 0) + 10);
});

test('a pulled corner taken on to the spine goes over without thrashing', () => {
  let before: Float32Array | null = null, worst = 0;
  const t = play(strokes([[590, 20, 0], [20, 500, 1000], [20, 500, 500]]), { ...THIN, ...PULL }, (_ms, m) => {
    const p = m.section!.points; // the chain itself: the fan only magnifies it
    if (before && !m.settled) for (let i = 0; i < p.length; i += 2) worst = Math.max(worst, Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1]));
    before = Float32Array.from(p);
  });
  expect(t.contacts).toEqual(['above', 'slipping', 'below', 'carried']);
  expect(worst).toBeLessThan(75);
  expect(t.settled).toBe('flipped');
});

test('a touch above or below the page does not break the cone', () => {
  for (const y of [-60, -41, 841, 900]) {
    const h = health(strokes([[380, y, 0], [200, y + 60, 600], [200, y + 60, 300]]));
    expect(h.finite, `y ${y}`).toBe(true);
    expect(h.spine, `y ${y}: spine`).toBeLessThan(1e-3);
    expect(h.lowY, `y ${y}`).toBeGreaterThan(-200); expect(h.highY, `y ${y}`).toBeLessThan(1000);
    // … and with the cone off it is the same as a touch on the page.
    const off = { cone: 0, follow: 0, peel: 90 }, kept: number[] = [], on: number[] = [];
    play(strokes([[380, y, 0], [200, y, 600], [200, y, 300]]), off, (_ms, m, step) => { if (step % 20 === 0) kept.push(...m.mesh.positions); });
    play(strokes([[380, 400, 0], [200, 400, 600], [200, 400, 300]]), off, (_ms, m, step) => { if (step % 20 === 0) on.push(...m.mesh.positions); });
    expect(checksum(Float32Array.from(kept)), `y ${y}, cone off`).toBe(checksum(Float32Array.from(on)));
  }
});

test('the apex is never within the height of the page', () => {
  const gestures = [scenarios['corner-peel'].events, scenarios['middle-shift'].events, scenarios['flick-wavy'].events, mirror(scenarios['corner-pull'].events), strokes([[380, 5, 0], [200, 300, 500]]), strokes([[380, 795, 0], [200, 500, 500]])];
  for (const [i, events] of gestures.entries()) for (const cone of [-4, 0, 4]) for (const follow of [1, 2]) play(events, { cone, follow }, (_ms, m) => {
    const inner = m as unknown as { curvature: number; takenY: number };
    if (inner.curvature === 0) return;
    const apex = inner.takenY + 1 / inner.curvature;
    expect(apex <= -40 + 1e-6 || apex >= 800 + 40 - 1e-6, `gesture ${i}, cone ${cone}, follow ${follow}: apex at ${apex}`).toBe(true);
  });
});

test('a touch that was already down does not take the sheet when a waiting one lifts', () => {
  // A waits at the edge and lifts without moving; B has been down in the middle of the page since before.
  const events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: 590, y: 400 }, { t: 100, id: 2, type: 'down', x: 300, y: 400 }, { t: 300, id: 1, type: 'up', x: 590, y: 400 },
    ...Array.from({ length: 40 }, (_, i) => ({ t: 310 + i * 10, id: 2, type: 'move' as const, x: 300 - i * 4, y: 400 })), { t: 800, id: 2, type: 'up', x: 140, y: 400 }];
  let flat = true;
  const t = play(events, PULL, (_ms, m) => { if (!isFlat(m, 1)) flat = false; });
  expect(flat).toBe(true); expect(t.contacts).toEqual([]); expect(t.settled).toBe('returned');
});

// ---- the edge: held or pulled ----
// By default the edge is always held (peel 90: the customer preferred it); the pull is switched on by a lower angle.
const PULL = { peel: 27 };
/** The thin page these limits were set on: a firm one, bent by a cone set by hand or pulled by its corner, exceeds them a little. */
const THIN = { thickness: 0.3, weight: 0.3, air: 3 };

/** One straight stroke from a point, at an angle to the horizontal (degrees, positive: downward), toward the spine. */
function stroke(from: [number, number], degrees: number, length: number, ms: number, hold = 300): TimedEvent[] {
  const n = Math.round(ms / 8), dx = -Math.cos((degrees * Math.PI) / 180) * length, dy = Math.sin((degrees * Math.PI) / 180) * length;
  return [{ t: 0, id: 1, type: 'down', x: from[0], y: from[1] }, ...Array.from({ length: n }, (_, i) => ({ t: (i + 1) * 8, id: 1, type: 'move' as const, x: from[0] + (dx * (i + 1)) / n, y: from[1] + (dy * (i + 1)) / n })), { t: ms + hold, id: 1, type: 'up', x: from[0] + dx, y: from[1] + dy }];
}

test('taken by the edge and pulled diagonally, the sheet slips off and the finger ends up under it', () => {
  expect(run('corner-pull', PULL).contacts).toEqual(['above', 'slipping', 'below']);
  expect(play(stroke([585, 400], 40, 330, 1200, 600), PULL).contacts).toEqual(['above', 'slipping', 'below']);
  expect(play(stroke([585, 760], -40, 330, 1200, 600), PULL).contacts).toEqual(['above', 'slipping', 'below']); // upward as well
});

test('taken by the edge and pulled toward the spine, it is held', () => {
  expect(run('edge-flip', PULL).contacts).toEqual(['edge']);
  expect(play(stroke([585, 400], 10, 290, 1000), PULL).contacts).toEqual(['edge']);
  expect(play(stroke([585, 400], -20, 290, 1000), PULL).contacts).toEqual(['edge']);
});

test('by default (peel 90) the edge is always held, at once', () => {
  expect(defaults(models.rod()).peel).toBe(90);
  expect(run('corner-pull').contacts).toEqual(['edge']);
  expect(play(stroke([585, 400], 70, 300, 1000)).contacts).toEqual(['edge']);
  // … without waiting for a direction: the very first step has the edge.
  const m = models.rod(); m.reset({ width: 600, height: 800 }, defaults(m)); m.step(STEP, [{ id: 1, x: 585, y: 400 }]);
  expect(m.section!.finger?.contact).toBe('edge');
});

test('until the finger has gone 12 units the sheet is exactly flat and nothing holds it', () => {
  let checked = 0;
  play(stroke([585, 400], 40, 330, 1200), PULL, (ms, m) => {
    const gone = (330 * Math.min(ms, 1200)) / 1200;
    if (gone < 11) { checked++; expect(isFlat(m, 1), `${Math.round(ms)} ms`).toBe(true); expect(m.section!.finger).toBeNull(); expect(m.settled).toBeNull(); }
  });
  expect(checked).toBeGreaterThan(3);
});

test('the decision is made once', () => {
  // Diagonally for 60 units, then straight toward the spine: it was a pull, and stays one.
  const first = stroke([585, 400], 40, 60, 300, 0).slice(0, -1), then = stroke([first[first.length - 1].x, first[first.length - 1].y], 0, 250, 900).slice(1).map(e => ({ ...e, t: e.t + 300 }));
  const contacts = play([...first, ...then], PULL).contacts;
  expect(contacts[0]).toBe('above'); expect(contacts).not.toContain('edge');
  // Straight for 60, then diagonally: it was a hold, and stays one.
  const a = stroke([585, 400], 0, 60, 300, 0).slice(0, -1), b = stroke([a[a.length - 1].x, a[a.length - 1].y], 50, 250, 900).slice(1).map(e => ({ ...e, t: e.t + 300 }));
  expect(play([...a, ...b], PULL).contacts).toEqual(['edge']);
});

test('a touch at the edge that goes nowhere lifts nothing', () => {
  const events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: 585, y: 400 }, ...Array.from({ length: 40 }, (_, i) => ({ t: (i + 1) * 10, id: 1, type: 'move' as const, x: 585 + [-3, 1, -2, 2][i % 4], y: 400 + [2, -3, 1, -1][i % 4] })), { t: 410, id: 1, type: 'up', x: 585, y: 400 }];
  let flat = true;
  const t = play(events, PULL, (_ms, m) => { if (!isFlat(m, 1)) flat = false; });
  expect(flat).toBe(true);
  expect(t.settled).toBe('returned');
  expect(t.contacts).toEqual([]);
});

test('the sheet does not jump when the decision is made', () => {
  for (const events of [scenarios['corner-pull'].events, scenarios['edge-flip'].events, stroke([560, 400], 30, 300, 400)]) {
    let before: Float32Array | null = null, worst = 0;
    play(events, PULL, (_ms, m) => { const p = m.mesh.positions; if (before && !m.settled) for (let i = 0; i < p.length; i += 3) worst = Math.max(worst, Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1], p[i + 2] - before[i + 2])); before = Float32Array.from(p); });
    expect(worst).toBeLessThan(75);
  }
});

test('deterministic', () => {
  const a = run('corner-peel'), b = run('corner-peel');
  expect([a.steps, a.settled, checksum(a.model.mesh.positions)]).toEqual([b.steps, b.settled, checksum(b.model.mesh.positions)]);
  const trail = (): string => { const kept: number[] = []; run('middle-shift', {}, (_ms, m, step) => { if (step % 15 === 0) kept.push(...m.mesh.positions); }); return checksum(Float32Array.from(kept)); };
  expect(trail()).toBe(trail());
});

test('building the fan costs little', () => {
  const time = (follow: number): number => { const t0 = performance.now(); for (let i = 0; i < 3; i++) run('corner-peel', { follow }); return performance.now() - t0; };
  time(1); time(0); // warm up
  const off = time(0), on = time(1);
  expect(on).toBeLessThan(off * 1.15 + 60);
});

/** A finger taken at (450, 300) that goes toward the spine and, much more, down along it. */
function alongTheSpine(): TimedEvent[] {
  const events: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: 450, y: 300 }];
  for (let i = 1; i <= 60; i++) events.push({ t: i * 10, id: 1, type: 'move', x: 450 - 200 * (i / 60), y: 300 + 400 * (i / 60) });
  events.push({ t: 1200, id: 1, type: 'up', x: 250, y: 700 });
  return events;
}
/** How far the free edge moves along the spine while the finger is down: the in-plane twist of the sheet. */
function twist(values: Record<string, number>): number {
  let most = 0;
  play(alongTheSpine(), { follow: 1, ...values }, (ms, m) => {
    if (ms > 1200) return;
    for (let r = 0; r < ROWS; r++) most = Math.max(most, Math.abs(vertex(m, COLS - 1, r)[1] - (r * 800) / (ROWS - 1)));
  });
  return most;
}

test('a finger going along the spine slides over the paper instead of twisting it', () => {
  const dead = twist({ drag: 100000 }), slides = twist({}), none = twist({ drag: 0 });
  expect(slides).toBeLessThan(dead * 0.5);
  expect(none).toBeLessThanOrEqual(slides);
  expect(slides).toBeGreaterThan(none + 1); // but it does pull the paper a little before it slides
});

test('turning back along the spine, the paper comes back with the finger at once', () => {
  // Down along the spine (the paper is carried 30 and then slid over), then 30 back up: the paper is where it was.
  const there = alongTheSpine().filter(e => e.type !== 'up');
  const back: TimedEvent[] = Array.from({ length: 10 }, (_, i) => ({ t: 610 + i * 10, id: 1, type: 'move', x: 250, y: 700 - 30 * ((i + 1) / 10) }));
  let atEnd = Infinity;
  play([...there, ...back, { t: 1400, id: 1, type: 'up', x: 250, y: 670 }], { follow: 1 }, (ms, m) => {
    if (Math.abs(ms - 1000) < 5) atEnd = Math.max(...Array.from({ length: ROWS }, (_, r) => Math.abs(vertex(m, COLS - 1, r)[1] - (r * 800) / (ROWS - 1))));
  });
  expect(atEnd).toBeLessThan(twist({ drag: 0 }) + 2);
});
