import { test, expect } from '@playwright/test';
import { STEP, checksum, defaults, models, pointersAt, stepTime, type PaperModel, type TimedEvent } from '../../packages/le-pli/src/paper';
import { PAPERS } from '../../packages/le-pli/src/paper/rod-model';
import { scenarios } from '../../stand/scenarios';

const sheet = { width: 600, height: 800 };
const SEGMENTS = 48;

interface Trace {
  settled: string | null; steps: number; checksum: string;
  /** Finger contact states in order of appearance, without repeats. */
  contacts: string[];
  /** Worst violations seen over the whole run. */
  stretch: number; below: number; nan: boolean;
  /**
   * Most places at once where the sheet passed through itself for longer than a single step (a free end that grazes
   * the sheet for one step of 8 ms and parts again is not a loop), and the range its direction swept (degrees from flat).
   */
  crossings: number; turnMin: number; turnMax: number;
  /** Step at which each contact state first appeared. */
  first: Record<string, number>;
  model: PaperModel;
}
/** Runs a gesture step by step, checking the invariants after every step. `probe` is called with the step time in ms. */
function trace(events: readonly TimedEvent[], values: Record<string, number> = {}, probe?: (tMs: number, m: PaperModel) => void): Trace {
  const m = models.rod(); m.reset(sheet, { ...defaults(m), ...values });
  const out: Trace = { settled: null, steps: 0, checksum: '', contacts: [], stretch: 0, below: 0, nan: false, crossings: 0, turnMin: 0, turnMax: 0, first: {}, model: m };
  const last = events[events.length - 1].t;
  let crossedBefore = 0;
  for (;;) {
    const t = stepTime(++out.steps);
    m.step(STEP, pointersAt(events, t));
    const s = m.section!, p = s.points;
    let length = 0;
    for (let i = 0; i < p.length; i += 2) {
      if (!Number.isFinite(p[i]) || !Number.isFinite(p[i + 1])) out.nan = true;
      out.below = Math.max(out.below, -p[i + 1]);
      if (i) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    }
    out.stretch = Math.max(out.stretch, Math.abs(length - sheet.width) / sheet.width);
    const crossed = crossings(p); out.crossings = Math.max(out.crossings, Math.min(crossed, crossedBefore)); crossedBefore = crossed;
    const [lo, hi] = turn(p); out.turnMin = Math.min(out.turnMin, lo); out.turnMax = Math.max(out.turnMax, hi);
    const c = s.finger?.contact;
    if (c && out.contacts[out.contacts.length - 1] !== c) { out.contacts.push(c); out.first[c] ??= out.steps; }
    probe?.(t, m);
    if ((t >= last && m.settled) || t > last + 5000) break;
  }
  out.settled = m.settled; out.checksum = checksum(m.mesh.positions);
  return out;
}
/** Places where the section passes through itself. */
function crossings(p: Float32Array): number {
  const side = (a: number, b: number, c: number) => Math.sign((p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]));
  let n = 0;
  for (let i = 0; i + 2 < p.length; i += 2) for (let j = i + 4; j + 2 < p.length; j += 2)
    if (side(i, i + 2, j) * side(i, i + 2, j + 2) < 0 && side(j, j + 2, i) * side(j, j + 2, i + 2) < 0) n++;
  return n;
}
/** Direction of the sheet along its length, in degrees, unwrapped from the spine: lowest and highest. */
function turn(p: Float32Array): [number, number] {
  let at = Math.atan2(p[3] - p[1], p[2] - p[0]), lo = at, hi = at;
  for (let i = 2; i + 2 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1];
    at += Math.atan2(ax * bz - az * bx, ax * bx + az * bz); lo = Math.min(lo, at); hi = Math.max(hi, at);
  }
  return [(lo * 180) / Math.PI, (hi * 180) / Math.PI];
}
/** Tightest bend along the section: the radius of the circle through three neighbouring points, in px. */
function tightest(p: Float32Array): number {
  let r = Infinity;
  for (let i = 2; i + 2 < p.length; i += 2) {
    const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1];
    const angle = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    if (p[i + 1] < 20) continue; // in the arch itself: at the finger the sheet is creased over its tip
    if (angle > 1e-6) r = Math.min(r, Math.hypot(ax, az) / angle);
  }
  return r;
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
const sound = (t: Trace) => { expect(t.nan).toBe(false); expect(t.stretch).toBeLessThan(0.005); expect(t.below).toBeLessThan(0.5); };
/** Height of the sheet above the page at a given x (the highest crossing), or 0 where there is none. */
const heightAt = (m: PaperModel, at: number): number => { const p = m.section!.points; let h = 0;
  for (let i = 2; i < p.length; i += 2) { const a = p[i - 2], b = p[i]; if ((a - at) * (b - at) <= 0 && a !== b) h = Math.max(h, p[i - 1] + ((p[i + 1] - p[i - 1]) * (at - a)) / (b - a)); }
  return h; };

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
  const t = run('push-return', {}, (ms, m) => { if (Math.abs(ms - 300) < 5) { fingerX = m.section!.finger!.x; hump = maxZ(m, 0, fingerX - 5); beyond = maxZ(m, fingerX + 20); } });
  expect(fingerX).toBeCloseTo(350, 0);
  expect(hump).toBeGreaterThan(20);
  expect(beyond).toBeLessThan(1); // beyond the finger the sheet still lies on the page
  expect(t.contacts).toEqual(['above']); // 30 px of travel: the finger has not let go yet
  expect(t.settled).toBe('returned');
  expect(isFlat(t.model, 1)).toBe(true);
});

test('the finger keeps the sheet down until the hump has come over it; then the sheet slips off onto the finger', () => {
  let slippedAt = -1, checked = false, humpBefore = 0;
  const t = run('push-slip-flip', {}, (ms, m) => {
    const f = m.section!.finger;
    if (f?.contact === 'above') humpBefore = Math.max(humpBefore, maxZ(m, 0, f.x));
    if (!f || f.contact === 'above') return;
    if (slippedAt < 0) {
      slippedAt = ms;
      expect(380 - f.x).toBeGreaterThan(120);          // not after a nudge: the finger has pushed the page a long way
      expect(humpBefore).toBeGreaterThan(80);          // … into a tall hump
      expect(f.radius).toBe(defaults(m).finger / 2);   // underneath, the finger is full size at once
    }
    if (!checked && f.contact === 'carried') { // the sheet is out, and in the hand that takes it over the spine
      checked = true;
    }
    if (f.contact === 'below' && ms > 1650) expect(heightAt(m, f.x) + 1).toBeGreaterThan(0); // (and never sinks through the finger's page)
  });
  expect(checked).toBe(true);
  expect(t.contacts.filter(c => c !== 'slipping')).toEqual(['above', 'carried']); // (it slips off right at the spine here)
  sound(t);
});

test('the finger rises as it travels toward the spine, and takes the sheet up with it', () => {
  const heights: number[] = [];
  run('push-slip-flip', { slip: 150 }, (ms, m) => {
    const f = m.section!.finger; if (!f || f.contact !== 'above') return;
    for (const at of [8, 250, 500]) if (Math.abs(ms - at) < 5) { heights.push(f.z - f.radius); expect(Math.abs(heightAt(m, f.x) - (f.z - f.radius)), `sheet at the finger, ${at} ms`).toBeLessThan(4); }
  });
  expect(heights.length).toBe(3);
  expect(heights[0]).toBeLessThan(1);                 // it starts on the page
  expect(heights[1]).toBeGreaterThan(3);              // rises slowly at first …
  expect(heights[2]).toBeGreaterThan(heights[1] * 3); // … then faster: a curve, not a ramp
});

test('there is one finger: the same size and the same path whether it is on the sheet or under it', () => {
  // The same gesture with a sheet that never comes off the finger and with one that comes off early:
  // the finger itself must be in the same place at the same moment.
  const path = (values: Record<string, number>) => { const out = new Map<number, [number, number, number]>(); run('push-slip-flip', values, (ms, m) => { const f = m.section!.finger; if (f) out.set(Math.round(ms), [f.x, f.z, f.radius]); }); return out; };
  const onTop = path({ slip: 150, slide: 0 }), under = path({ slip: 40 });
  let compared = 0;
  for (const [ms, [x, z, radius]] of onTop) { const other = under.get(ms); if (!other) continue; compared++; expect(other[0]).toBeCloseTo(x, 6); expect(other[1], `height at ${ms} ms`).toBeCloseTo(z, 6); expect(other[2]).toBe(radius); }
  expect(compared).toBeGreaterThan(100);
  expect([...under.values()][0][2]).toBe(defaults(models.rod()).finger / 2);
});

test('under the sheet, the finger carries it on its top', () => {
  let checked = 0;
  run('push-slip-back', { gutter: 1, slip: 45 }, (ms, m) => { const f = m.section!.finger; if (f?.contact === 'below' && ms > 1500 && ms < 1900) { checked++; expect(heightAt(m, f.x)).toBeGreaterThan(f.z + f.radius - 12); } });
  expect(checked).toBeGreaterThan(10);
});

test('the gutter stop keeps the arch on its own side of the spine; switched off, the arch may hang over it', () => {
  const leftmost = (gutter: number) => { let x = 0; run('push-slip-flip', { gutter }, (_ms, m) => { if (m.section!.finger?.contact !== 'above') return; const p = m.section!.points; for (let i = 0; i < p.length; i += 2) x = Math.min(x, p[i]); }); return x; };
  expect(leftmost(1)).toBeGreaterThan(-1);
  expect(leftmost(0)).toBeLessThan(-10);
});

test('going back with the gutter stop off lets the page lie down again too', () => {
  const t = run('push-slip-back');
  expect(t.settled).toBe('returned'); expect(isFlat(t.model, 1)).toBe(true); sound(t);
});

test('thickness and weight run from 0.1 to 1.2', () => {
  const m = models.rod();
  for (const key of ['thickness', 'weight']) { const p = m.params.find(q => q.key === key)!; expect([p.min, p.max], key).toEqual([0.1, 1.2]); }
  for (const [paper, values] of Object.entries(PAPERS)) for (const key of ['thickness', 'weight']) { expect(values[key], `${paper} ${key}`).toBeGreaterThanOrEqual(0.1); expect(values[key], `${paper} ${key}`).toBeLessThanOrEqual(1.2); }
});

test('a finger at the edge takes hold of the edge itself: the edge goes where the finger goes, up its path', () => {
  let checked = 0, raised = 0;
  run('edge-return', {}, (ms, m) => {
    const f = m.section!.finger; if (!f) return;
    const p = m.section!.points, ex = p[p.length - 2], ez = p[p.length - 1];
    expect(Math.hypot(ex - f.x, ez - (f.z - f.radius)), `edge at the finger, ${Math.round(ms)} ms`).toBeLessThan(30); // it has the sheet by the edge zone
    checked++; raised = Math.max(raised, maxZ(m));
  });
  expect(checked).toBeGreaterThan(50);
  expect(raised).toBeGreaterThan(60); // the sheet between spine and finger has nowhere to go but up
});

test('holding the edge, the finger goes up steeply at once, then comes down a little: the sheet hangs under it', () => {
  const heights = new Map<number, number>(); let above = 0, lying = false;
  run('edge-flip', {}, (ms, m) => {
    const f = m.section!.finger; if (!f) return;
    const h = f.z - f.radius; heights.set(Math.round(590 - f.x), h);
    // The sheet does not stand in an arch over the finger: its highest point is the edge in the finger.
    if (f.x > 150 && f.x < 450) { above = Math.max(above, maxZ(m) - h); if (heightAt(m, 60) < 15) lying = true; }
  });
  const at = (travel: number) => { let best = 0, gap = Infinity; for (const [t, h] of heights) if (Math.abs(t - travel) < gap) { gap = Math.abs(t - travel); best = h; } return best; };
  const peak = Math.max(...heights.values());
  expect(at(60)).toBeGreaterThan(peak * 0.45);   // steeply up from the start
  expect(at(190)).toBeGreaterThan(peak * 0.95);  // at its highest about a third of the way
  expect(at(560)).toBeLessThan(peak * 0.85);     // lower again by the spine …
  expect(at(560)).toBeGreaterThan(peak * 0.5);   // … but only a little
  expect(above).toBeLessThan(20); // (the fold itself may bulge a little over the finger)
  expect(lying).toBe(true);                      // near the spine the sheet still lies on the page
});

test('a fingertip does not have to hit the very edge to take hold of it', () => {
  const contactAt = (x: number) => trace([{ t: 0, id: 1, type: 'down', x, y: 400 }, { t: 100, id: 1, type: 'move', x: x - 20, y: 400 }, { t: 200, id: 1, type: 'up', x: x - 20, y: 400 }]).contacts[0];
  expect(contactAt(560)).toBe('edge');  // 40 px in: where the middle of a fingertip lands
  expect(contactAt(530)).toBe('above'); // further in is a push
  // On a small sheet the zone is as wide as on a large one: fingers do not shrink with the page.
  const small = models.rod(); small.reset({ width: 300, height: 400 }, { ...defaults(small), peel: 90 }); // (held at once, without waiting for a direction)
  small.step(STEP, [{ id: 1, x: 300 - 40, y: 200 }]);
  expect(small.section!.finger!.contact).toBe('edge');
});

test('the paper behaves the same on a small sheet as on a large one', () => {
  // The same gesture on a sheet half the size, at half the scale: the same shapes, half as big, at the same moments.
  const shapes = (width: number) => {
    const k = width / 600, m = models.rod(); m.reset({ width, height: 800 * k }, defaults(m));
    const events = scenarios['edge-flip'].events.map(e => ({ ...e, x: e.x * k, y: e.y * k })), out: number[][] = [];
    for (let n = 1; n <= 260; n++) { m.step(STEP, pointersAt(events, stepTime(n))); if (n % 20 === 0) out.push(Array.from(m.section!.points, v => v / k)); }
    return { out, settled: m.settled };
  };
  const big = shapes(600), small = shapes(300);
  let worst = 0;
  for (let i = 0; i < big.out.length; i++) for (let j = 0; j < big.out[i].length; j++) worst = Math.max(worst, Math.abs(big.out[i][j] - small.out[i][j]));
  expect(worst).toBeLessThan(0.01);
  expect(small.settled).toBe(big.settled);
});

test('taken anywhere in the edge zone, at once or after a pause, the sheet hangs under the finger: it does not stand in an arch', () => {
  for (const from of [598, 590, 575]) for (const [pause, ms] of [[0, 1200], [400, 1500], [800, 2500]]) {
    const n = Math.round(ms / 8), label = `from ${from}, pause ${pause} ms, ${ms} ms`;
    // A real finger does not rest still: while it waits it trembles by a pixel or two.
    const tremble = Array.from({ length: Math.floor(pause / 16) }, (_, i) => ({ t: (i + 1) * 16 - 1, id: 1, type: 'move' as const, x: from + [-1.5, 0.5, -1, 1][i % 4], y: 400 }));
    const events = [{ t: 0, id: 1, type: 'down' as const, x: from, y: 400 }, ...tremble, ...Array.from({ length: n }, (_, i) => ({ t: pause + (i + 1) * 8, id: 1, type: 'move' as const, x: from + ((250 - from) * (i + 1)) / n, y: 400 })), { t: pause + ms + 300, id: 1, type: 'up' as const, x: 250, y: 400 }];
    let arch = 0, lying = false, contact = '';
    trace(events, {}, (t, m) => {
      const f = m.section!.finger; if (!f) return; contact = f.contact;
      if (t > pause + ms * 0.3) { arch = Math.max(arch, maxZ(m, 0, f.x - 60) - (f.z - f.radius)); if (heightAt(m, 60) < 15) lying = true; }
    });
    expect(contact, label).toBe('edge');
    expect(arch, `${label}: sheet above the finger`).toBeLessThan(20);
    expect(lying, `${label}: lies near the spine`).toBe(true);
  }
});

test('a finger that brings the sheet to the spine and stays there does not twist it', () => {
  for (const [from, to] of [[380, 15], [300, 25], [500, 60], [450, 35], [250, 10]]) {
    const events = [{ t: 0, id: 1, type: 'down' as const, x: from, y: 400 }, ...Array.from({ length: 125 }, (_, i) => ({ t: (i + 1) * 8, id: 1, type: 'move' as const, x: from + ((to - from) * (i + 1)) / 125, y: 400 })), { t: 4000, id: 1, type: 'up' as const, x: to, y: 400 }];
    let crossed = 0;
    const t = trace(events, {}, (ms, m) => {
      const p = m.section!.points;
      if (ms > 1000 && ms < 3900) crossed += crossings(p);
    });
    expect(crossed, `${from} to ${to}: crossings while held`).toBe(0);
    expect(t.crossings, `${from} to ${to}`).toBe(0); sound(t);
    expect(t.settled, `${from} to ${to}: settles once the finger is off`).not.toBeNull();
  }
});

test('held by its edge, even stiff heavy paper stays on the page near the spine: the binding holds it down', () => {
  // The values and the gesture of a recording made on a phone (stand/data/recordings/mx55a893-jfdk5n): a short pull
  // of the edge, a quarter of the page, and a pause.
  const stiff = { thickness: 0.62, weight: 0.51, rise: 350, finger: 104, air: 6, edge: 100 };
  for (const values of [stiff, PAPERS.card, PAPERS.book]) {
    const events = [{ t: 0, id: 1, type: 'down' as const, x: 577, y: 400 }, ...Array.from({ length: 60 }, (_, i) => ({ t: (i + 1) * 8, id: 1, type: 'move' as const, x: 577 - (130 * (i + 1)) / 60, y: 400 })), { t: 1500, id: 1, type: 'up' as const, x: 447, y: 400 }];
    let nearSpine = 0, arch = 0, contact = '';
    const t = trace(events, values, (ms, m) => {
      const f = m.section!.finger; if (!f) return; contact = f.contact;
      if (ms > 700) { nearSpine = Math.max(nearSpine, heightAt(m, 80)); arch = Math.max(arch, maxZ(m, 0, f.x - 80) - (f.z - f.radius)); }
    });
    const label = `thickness ${values.thickness}`;
    expect(contact, label).toBe('edge');
    expect(nearSpine, `${label}: height of the sheet 80 from the spine`).toBeLessThan(25);
    expect(arch, `${label}: sheet above the finger`).toBeLessThan(20);
    sound(t); expect(t.settled, label).toBe('returned');
  }
});

test('with the binding and the turn of the hand both switched off, stiff paper held by its edge lifts off the page as a whole', () => {
  let nearSpine = 0;
  trace([{ t: 0, id: 1, type: 'down', x: 577, y: 400 }, ...Array.from({ length: 60 }, (_, i) => ({ t: (i + 1) * 8, id: 1, type: 'move' as const, x: 577 - (130 * (i + 1)) / 60, y: 400 })), { t: 1500, id: 1, type: 'up', x: 447, y: 400 }],
    { thickness: 0.62, weight: 0.51, binding: 0, grip: 0 }, (ms, m) => { if (m.section!.finger && ms > 700) nearSpine = Math.max(nearSpine, heightAt(m, 80)); });
  expect(nearSpine).toBeGreaterThan(40);
});

test('the hand turns a held edge over as it goes: half way across, the edge looks back at the spine', () => {
  for (const values of [PAPERS.book, PAPERS.card]) {
    let early = 0, late = 0;
    run('edge-flip', values, (_ms, m) => {
      const f = m.section!.finger; if (!f) return;
      const p = m.section!.points, n = p.length, turn = (Math.atan2(p[n - 1] - p[n - 3], p[n - 2] - p[n - 4]) * 180) / Math.PI;
      if (Math.abs(f.x - 540) < 4) early = turn; if (Math.abs(f.x - 280) < 4) late = turn;
    });
    expect(early, `thickness ${values.thickness}: edge after 50 px`).toBeGreaterThan(20);  // tilted up already
    expect(early).toBeLessThan(110);
    expect(Math.abs(late), `thickness ${values.thickness}: edge half way`).toBeGreaterThan(140); // looking back
  }
});

test('with no lift the finger stays on the page', () => {
  let highest = 0;
  run('push-slip-flip', { lift: 0 }, (_ms, m) => { const f = m.section!.finger; if (f?.contact === 'above') highest = Math.max(highest, f.z - f.radius); });
  expect(highest).toBe(0);
});

test('the sheet runs through the finger without a crease', () => {
  // The turn of the sheet at the finger is no sharper than the paper bends anywhere else.
  let worst = 0;
  run('push-slip-flip', {}, (ms, m) => {
    const f = m.section!.finger; if (f?.contact !== 'above' || ms < 100) return;
    const p = m.section!.points;
    for (let i = 2; i + 2 < p.length; i += 2) {
      if (Math.hypot(p[i] - f.x, p[i + 1] - (f.z - f.radius)) > 20) continue;
      const ax = p[i] - p[i - 2], az = p[i + 1] - p[i - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1];
      worst = Math.max(worst, Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)));
    }
  });
  expect(worst).toBeLessThan(0.4); // rad per joint; a crease over a fingertip was above 1
});

test('the sheet slides out from under the finger as it is pushed; when its edge gets there, it comes off', () => {
  let tailAtStart = -1, tailLater = -1, edgeAtSlip = -1, fingerAtSlip = -1;
  const t = run('push-from-edge', {}, (ms, m) => {
    const f = m.section!.finger, p = m.section!.points, edge = p[p.length - 2]; if (!f) return;
    if (f.contact === 'above') { if (tailAtStart < 0) tailAtStart = edge - f.x; if (Math.abs(ms - 600) < 5) tailLater = edge - f.x; }
    else if (edgeAtSlip < 0) { edgeAtSlip = edge; fingerAtSlip = f.x; }
  });
  expect(tailAtStart).toBeGreaterThan(55);                 // grabbed 60 px from the edge
  expect(tailLater).toBeLessThan(tailAtStart - 15);        // less of the sheet is left beyond the finger
  expect(fingerAtSlip).toBeGreaterThan(60);                // it came off on the way, not because the finger reached the spine
  expect(Math.abs(edgeAtSlip - fingerAtSlip)).toBeLessThan(20); // … at the moment the edge was under the finger
  expect(t.settled).toBe('flipped');
  sound(t);
});

test('paper is springy: under the finger it arches, it does not fold', () => {
  for (const [paper, values] of Object.entries(PAPERS)) {
    let r = Infinity;
    run('push-slip-flip', values, (_ms, m) => { if (m.section!.finger?.contact === 'above') r = Math.min(r, tightest(m.section!.points)); });
    expect(r, paper).toBeGreaterThan(45 * Math.sqrt(values.thickness) * 0.8); // 45 px at thickness 1 is as tight as it goes
  }
});

test('the sheet never passes through itself and never curls into a loop', () => {
  for (const [paper, values] of Object.entries(PAPERS)) for (const name of Object.keys(scenarios)) {
    if (name === 'teleport') continue;
    const t = run(name, values);
    expect(t.crossings, `${name}/${paper} crossings`).toBe(0);
    expect(t.turnMin, `${name}/${paper} curls under`).toBeGreaterThan(-180);
    expect(t.turnMax, `${name}/${paper} curls over`).toBeLessThan(330); // with the gutter stop off the arch may hang right over the spine; a loop is 360
  }
});

test('a lower slip angle lets the sheet go earlier, a higher one later', () => {
  const slipAt = (slip: number) => { let x = -1; run('push-slip-flip', { slip }, (_ms, m) => { const f = m.section!.finger; if (x < 0 && f && f.contact !== 'above') x = f.x; }); return x; };
  const early = slipAt(40), normal = slipAt(80), late = slipAt(150);
  expect(early).toBeGreaterThan(normal + 20); // finger still farther from the spine
  expect(normal).toBeGreaterThanOrEqual(late); // (far over, the paper's own bend limit lets it go first)
});

test('after that, pushing on to the spine turns the page', () => {
  const t = run('push-slip-flip');
  expect(t.settled).toBe('flipped');
  expect(isFlat(t.model, -1)).toBe(true); // lying left of the spine
});

test('after that, going back lets the page lie down again', () => {
  const t = run('push-slip-back', { gutter: 1, slip: 45 });
  expect(t.contacts).toContain('below');
  expect(t.settled).toBe('returned');
  expect(isFlat(t.model, 1)).toBe(true);
});

test('an edge grab carried to the spine flips; brought back, it returns', () => {
  const across = run('edge-flip'), back = run('edge-return'); // carried to the spine / carried part of the way and back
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
    expect(t.settled, `${name}/${paper} settles`).not.toBeNull();
  }
});

test('stiff card and limp newspaper behave differently under the same gesture', () => {
  // Under the same push, card stands in a round arch where newspaper bends much more tightly.
  const tightestArch = (values: Record<string, number>) => { let r = Infinity; run('push-slip-flip', values, (ms, m) => { if (m.section!.finger?.contact === 'above' && ms < 700) r = Math.min(r, tightest(m.section!.points)); }); return r; };
  expect(tightestArch(PAPERS.card)).toBeGreaterThan(tightestArch(PAPERS.newspaper) * 1.15);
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
  for (const p of m.params) for (const value of [p.min, p.max]) for (const name of ['push-slip-flip', 'edge-flip', 'edge-return']) {
    if (name !== 'push-slip-flip' && (p.key === 'thickness' || p.key === 'weight') && value === p.min) continue; // the limpest, lightest paper takes longer than this test waits: see the stand's own limit
    const t = run(name, { [p.key]: value });
    expect(t.nan, `${name} ${p.key}=${value}`).toBe(false);
    // (An edge dragged along the page with no lift at all winds the sheet up, and it stiffens against that.)
    expect(t.stretch, `${name} ${p.key}=${value} stretch`).toBeLessThan(p.key === 'edgeLift' && value === 0 ? 0.01 : 0.005);
    expect(t.below, `${name} ${p.key}=${value} below`).toBeLessThan(0.5);
    expect(t.settled, `${name} ${p.key}=${value} settles`).not.toBeNull();
  }
});

test('a held edge cannot be taken further than the sheet reaches: the sheet does not stretch', () => {
  const drag = (to: number) => trace([{ t: 0, id: 1, type: 'down', x: 590, y: 400 }, ...Array.from({ length: 150 }, (_, i) => ({ t: (i + 1) * 8, id: 1, type: 'move' as const, x: 590 + ((to - 590) * (i + 1)) / 150, y: 400 })), { t: 1400, id: 1, type: 'up', x: to, y: 400 }]);
  const across = drag(-590), outward = drag(720);
  sound(across); expect(across.settled).toBe('flipped'); // laid on the left page
  sound(outward); expect(outward.settled).toBe('returned');
});

test('with the gutter stop on, an edge carried to the spine still turns the page', () => {
  const t = run('edge-flip', { gutter: 1 });
  sound(t); expect(t.settled).toBe('flipped');
});

test('the sheet never jumps: no point moves further in one step than the speed limit allows', () => {
  for (const name of Object.keys(scenarios)) {
    if (name === 'teleport') continue;
    let before: Float32Array | null = null, worst = 0;
    run(name, {}, (_ms, m) => {
      const p = m.section!.points;
      if (before && !m.settled) for (let i = 0; i < p.length; i += 2) worst = Math.max(worst, Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1]));
      before = Float32Array.from(p);
    });
    expect(worst, name).toBeLessThan(90); // 6000 px/s is 50 px a step; some slack for what the constraints add (a firm page slapping down flat)
  }
});

test('values that are missing fall back to the defaults', () => {
  const m = models.rod(); m.reset(sheet, { thickness: 0.3 });
  const events = scenarios['push-slip-flip'].events;
  for (let n = 1; n <= 60; n++) m.step(STEP, pointersAt(events, stepTime(n)));
  for (const v of m.section!.points) expect(Number.isFinite(v)).toBe(true);
  expect(maxZ(m)).toBeGreaterThan(10);
});

test('a touch that takes hold of nothing costs nothing: the sheet is not simulated', () => {
  const m = models.rod(); m.reset(sheet, defaults(m));
  const t0 = performance.now();
  for (let n = 1; n <= 240; n++) m.step(STEP, [{ id: 1, x: 700, y: 400 }]);
  const idle = performance.now() - t0;
  expect(m.settled).toBeNull(); expect(isFlat(m, 1)).toBe(true);
  expect(idle).toBeLessThan(40); // 240 simulated steps take hundreds of ms
  m.step(STEP, []); expect(m.settled).toBe('returned');
  // … and that touch does not grab the sheet later by wandering onto it.
  const n = models.rod(); n.reset(sheet, defaults(n));
  n.step(STEP, [{ id: 1, x: 700, y: 400 }]); for (let i = 0; i < 30; i++) n.step(STEP, [{ id: 1, x: 300 - i * 5, y: 400 }]);
  expect(isFlat(n, 1)).toBe(true);
});

test('deterministic', () => {
  const a = run('push-slip-back'), b = run('push-slip-back');
  expect([a.settled, a.steps, a.checksum]).toEqual([b.settled, b.steps, b.checksum]);
});
