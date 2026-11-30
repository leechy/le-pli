import { test, expect } from '@playwright/test';
import { STEP, checksum, defaults, models, pointersAt, stepTime, type PaperModel, type TimedEvent } from '../../src/paper';
import { PAPERS } from '../../src/paper/rod-model';
import { scenarios } from '../../stand/scenarios';

const sheet = { width: 600, height: 800 };
const SEGMENTS = 48;

interface Trace {
  settled: string | null; steps: number; checksum: string;
  /** Finger contact states in order of appearance, without repeats. */
  contacts: string[];
  /** Worst violations seen over the whole run. */
  stretch: number; below: number; inside: number; nan: boolean;
  /** Step at which each contact state first appeared. */
  first: Record<string, number>;
  model: PaperModel;
}
/** Runs a gesture step by step, checking the invariants after every step. `probe` is called with the step time in ms. */
function trace(events: readonly TimedEvent[], values: Record<string, number> = {}, probe?: (tMs: number, m: PaperModel) => void): Trace {
  const m = models.rod(); m.reset(sheet, { ...defaults(m), ...values });
  const out: Trace = { settled: null, steps: 0, checksum: '', contacts: [], stretch: 0, below: 0, inside: 0, nan: false, first: {}, model: m };
  const last = events[events.length - 1].t;
  for (;;) {
    const t = stepTime(++out.steps);
    m.step(STEP, pointersAt(events, t));
    const s = m.section!, p = s.points;
    let length = 0;
    for (let i = 0; i < p.length; i += 2) {
      if (!Number.isFinite(p[i]) || !Number.isFinite(p[i + 1])) out.nan = true;
      out.below = Math.max(out.below, -p[i + 1]);
      if (i) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      // Only a finger that supports the sheet from below is an obstacle; a finger on top presses the sheet instead.
      if (s.finger && s.finger.contact === 'below') out.inside = Math.max(out.inside, s.finger.radius - Math.hypot(p[i] - s.finger.x, p[i + 1]));
    }
    out.stretch = Math.max(out.stretch, Math.abs(length - sheet.width) / sheet.width);
    const c = s.finger?.contact;
    if (c && out.contacts[out.contacts.length - 1] !== c) { out.contacts.push(c); out.first[c] ??= out.steps; }
    probe?.(t, m);
    if ((t >= last && m.settled) || t > last + 5000) break;
  }
  out.settled = m.settled; out.checksum = checksum(m.mesh.positions);
  return out;
}
const run = (name: string, values: Record<string, number> = {}, probe?: (tMs: number, m: PaperModel) => void) => trace(scenarios[name].events, values, probe);
const maxZ = (m: PaperModel, from = -Infinity, to = Infinity): number => { let z = 0; const p = m.section!.points; for (let i = 0; i < p.length; i += 2) if (p[i] >= from && p[i] <= to) z = Math.max(z, p[i + 1]); return z; };
const isFlat = (m: PaperModel, side: 1 | -1): boolean => {
  const { cols, rows, positions } = m.mesh;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    if (positions[i] !== Math.fround((side * c * 600) / (cols - 1)) || positions[i + 1] !== Math.fround((r * 800) / (rows - 1)) || positions[i + 2] !== 0) return false;
  }
  return true;
};
const sound = (t: Trace) => { expect(t.nan).toBe(false); expect(t.stretch).toBeLessThan(0.005); expect(t.below).toBeLessThan(0.5); expect(t.inside).toBeLessThan(0.5); };

test('reset is exactly flat, and the grid is 49 × 57', () => {
  const m = models.rod(); m.reset(sheet, defaults(m));
  expect([m.mesh.cols, m.mesh.rows]).toEqual([SEGMENTS + 1, 57]);
  expect(isFlat(m, 1)).toBe(true);
  expect(m.settled).toBeNull();
  expect(m.section!.points.length).toBe((SEGMENTS + 1) * 2);
});

test('the spine never moves', () => {
  run('push-slip-flip', {}, (_t, m) => {
    const { cols, rows, positions } = m.mesh;
    for (let r = 0; r < rows; r += 8) { const i = r * cols * 3; expect([positions[i], positions[i + 2]]).toEqual([0, 0]); }
  });
});

test('a finger moving away from the spine, along the spine, or tapping lifts nothing', () => {
  for (const name of ['away', 'along', 'tap']) {
    let highest = 0;
    const t = run(name, {}, (_t, m) => { highest = Math.max(highest, maxZ(m)); });
    expect(highest, name).toBeLessThan(1);
    expect(t.settled, name).toBe('returned');
    expect(isFlat(t.model, 1), name).toBe(true);
  }
});

test('pushing toward the spine raises a hump between the spine and the finger', () => {
  let hump = 0, beyond = Infinity, fingerX = 0;
  const t = run('push-return', {}, (ms, m) => { if (Math.abs(ms - 600) < 5) { fingerX = m.section!.finger!.x; hump = maxZ(m, 0, fingerX - 5); beyond = maxZ(m, fingerX + 30); } });
  expect(fingerX).toBeCloseTo(280, 0);
  expect(hump).toBeGreaterThan(20);
  expect(beyond).toBeLessThan(1); // right of the finger the sheet still lies on the page
  expect(t.contacts[0]).toBe('above');
  expect(t.settled).toBe('returned');
  expect(isFlat(t.model, 1)).toBe(true);
});

test('pushing further makes the sheet come out from under the finger and lie on it', () => {
  let checked = false;
  const t = run('push-slip-flip', {}, (_ms, m) => {
    const f = m.section!.finger;
    if (f?.contact === 'below' && !checked) {
      checked = true;
      const p = m.section!.points, tip = [p[p.length - 2], p[p.length - 1]];
      expect(tip[1]).toBeGreaterThan(f.radius * 0.5); // the free edge is up in the air, not under the finger
    }
  });
  expect(checked).toBe(true);
  expect(t.contacts.join('>')).toMatch(/^above(>slipping)?>below$/);
  sound(t);
});

test('after that, pushing on to the spine turns the page', () => {
  const t = run('push-slip-flip');
  expect(t.settled).toBe('flipped');
  expect(isFlat(t.model, -1)).toBe(true); // lying left of the spine
});

test('after that, going back lets the page lie down again', () => {
  const t = run('push-slip-back');
  expect(t.contacts).toContain('below');
  expect(t.settled).toBe('returned');
  expect(isFlat(t.model, 1)).toBe(true);
});

test('an edge grab carried across the spine flips; brought back, it returns', () => {
  const across = run('edge-flip'), back = run('edge-return');
  expect(across.contacts).toEqual(['edge']); expect(back.contacts).toEqual(['edge']);
  expect(across.settled).toBe('flipped');
  expect(back.settled).toBe('returned');
});

test('invariants hold in every scenario and for every paper, and the sheet always settles', () => {
  for (const [paper, values] of Object.entries(PAPERS)) for (const name of Object.keys(scenarios)) {
    if (name === 'teleport') continue; // has its own test: it is allowed to be out of tolerance for a moment
    const t = run(name, values);
    expect(t.nan, `${name}/${paper}`).toBe(false);
    expect(t.stretch, `${name}/${paper} stretch`).toBeLessThan(0.005);
    expect(t.below, `${name}/${paper} below the page`).toBeLessThan(0.5);
    expect(t.inside, `${name}/${paper} inside the finger`).toBeLessThan(0.5);
    expect(t.settled, `${name}/${paper} settles`).not.toBeNull();
  }
});

test('card makes a taller, wider hump than newspaper under the same push', () => {
  const measure = (values: Record<string, number>) => { let h = 0; run('push-return', values, (ms, m) => { if (Math.abs(ms - 600) < 5) h = maxZ(m, 0, m.section!.finger!.x); }); return h; };
  const card = measure(PAPERS.card), news = measure(PAPERS.newspaper);
  expect(card).toBeGreaterThan(20); expect(news).toBeGreaterThan(5);
  expect(card).not.toBeCloseTo(news, 0); // the papers really behave differently
});

test('a finger outside the sheet does not break anything', () => {
  for (const x of [-50, 700, 2]) {
    const t = trace([{ t: 0, id: 1, type: 'down', x, y: 400 }, { t: 200, id: 1, type: 'move', x: x - 30, y: 400 }, { t: 400, id: 1, type: 'up', x: x - 30, y: 400 }]);
    sound(t);
    expect(t.settled, `x=${x}`).toBe('returned');
  }
});

test('a finger that jumps 400 px in one step does not blow the sheet up', () => {
  let worstLater = 0;
  const t = run('teleport', {}, (ms, m) => {
    if (ms < 216) return; // 0.2 s after the jump everything must be back within tolerance
    const p = m.section!.points; let length = 0;
    for (let i = 2; i < p.length; i += 2) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    worstLater = Math.max(worstLater, Math.abs(length - 600) / 600);
  });
  expect(t.nan).toBe(false);
  expect(worstLater).toBeLessThan(0.005);
  expect(t.settled).not.toBeNull();
});

test('extremes of every parameter keep the invariants', () => {
  const m = models.rod();
  for (const p of m.params) for (const value of [p.min, p.max]) {
    const t = run('push-slip-flip', { [p.key]: value });
    expect(t.nan, `${p.key}=${value}`).toBe(false);
    expect(t.stretch, `${p.key}=${value} stretch`).toBeLessThan(0.005);
    expect(t.below, `${p.key}=${value} below`).toBeLessThan(0.5);
    expect(t.settled, `${p.key}=${value} settles`).not.toBeNull();
  }
});

test('deterministic', () => {
  const a = run('push-slip-back'), b = run('push-slip-back');
  expect([a.settled, a.steps, a.checksum]).toEqual([b.settled, b.steps, b.checksum]);
});
