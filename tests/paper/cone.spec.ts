import { test, expect } from '@playwright/test';
import { buildFan, createFan, fanPoint, type Fan } from '../../packages/le-pli/src/paper/cone';

const N = 48, SEG = 12.5, HEIGHT = 800, BASE = 300;

/** A chain from its lean at the spine and its turn at every joint. */
function chain(lean: number, turn: (joint: number) => number): { x: Float64Array; z: Float64Array; turns: number[] } {
  const x = new Float64Array(N + 1), z = new Float64Array(N + 1), turns = [0];
  let dir = lean;
  for (let i = 0; i < N; i++) { x[i + 1] = x[i] + SEG * Math.cos(dir); z[i + 1] = z[i] + SEG * Math.sin(dir); const t = i + 1 < N ? turn(i + 1) : 0; turns.push(t); dir += t; }
  return { x, z, turns };
}
const SHAPES = {
  flat: chain(0, () => 0),
  arc: chain(0.3, () => 0.05),
  hump: chain(0.9, j => (j < 30 ? -0.06 : 0.04)),
};
const CURVATURES = [-1 / 400, 1 / 600, -1 / 2500, 1 / 2500]; // apex above the page, below it, and far either way
const at = (fan: Fan, X: number, Y: number): [number, number, number] => { const out = new Float64Array(3); fanPoint(fan, SEG, X, Y, out, 0); return [out[0], out[1], out[2]]; };
const dist = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function fanOf(shape: keyof typeof SHAPES, k: number): Fan { const fan = createFan(N); buildFan(fan, SHAPES[shape].x, SHAPES[shape].z, SEG, k, BASE); return fan; }

test('the spine stays where it is', () => {
  for (const k of CURVATURES) { const fan = fanOf('hump', k); for (let Y = 0; Y <= HEIGHT; Y += 50) { const p = at(fan, 0, Y); expect(Math.abs(p[0]) + Math.abs(p[1] - Y) + Math.abs(p[2]), `k ${k}, Y ${Y}`).toBeLessThan(1e-9); } }
});

test('a flat chain gives a flat sheet', () => {
  for (const k of CURVATURES) { const fan = fanOf('flat', k); for (let X = 0; X <= 600; X += 37.5) for (let Y = 0; Y <= HEIGHT; Y += 100) expect(dist(at(fan, X, Y), [X, Y, 0]), `k ${k} at ${X}, ${Y}`).toBeLessThan(1e-8); }
});

test('distances along a ruling are kept', () => {
  for (const k of CURVATURES) {
    const fan = fanOf('hump', k), apexY = BASE + 1 / k, away = k < 0 ? 1 : -1; // the page lies on this side of the apex
    for (const angle of [0.05, 0.2, 0.45]) {
      const point = (r: number): [number, number] => [r * Math.sin(angle), apexY + away * r * Math.cos(angle)];
      const [x1, y1] = point(Math.abs(1 / k) + 60), [x2, y2] = point(Math.abs(1 / k) + 260);
      expect(dist(at(fan, x1, y1), at(fan, x2, y2)), `k ${k}, angle ${angle}`).toBeCloseTo(200, 8);
      expect(dist(at(fan, x1, y1), [0, apexY, 0])).toBeCloseTo(Math.abs(1 / k) + 60, 8);
    }
  }
});

test('distances inside a wedge are kept', () => {
  for (const k of CURVATURES) for (const shape of ['arc', 'hump'] as const) {
    const fan = fanOf(shape, k), apexY = BASE + 1 / k, away = k < 0 ? 1 : -1, far = Math.abs(1 / k);
    for (const i of [0, 7, 23, 47]) {
      const a1 = fan.phi[i] + (fan.phi[i + 1] - fan.phi[i]) * 0.2, a2 = fan.phi[i] + (fan.phi[i + 1] - fan.phi[i]) * 0.9;
      const p1: [number, number] = [(far + 40) * Math.sin(a1), apexY + away * (far + 40) * Math.cos(a1)], p2: [number, number] = [(far + 300) * Math.sin(a2), apexY + away * (far + 300) * Math.cos(a2)];
      expect(dist(at(fan, ...p1), at(fan, ...p2)), `${shape}, k ${k}, wedge ${i}`).toBeCloseTo(Math.hypot(p1[0] - p2[0], p1[1] - p2[1]), 8);
    }
  }
});

test('the angle between neighbouring wedges is the chain\'s joint angle', () => {
  const normal = (fan: Fan, i: number): number[] => { const a = i * 3, u = fan.u, t = fan.t; return [u[a + 1] * t[a + 2] - u[a + 2] * t[a + 1], u[a + 2] * t[a] - u[a] * t[a + 2], u[a] * t[a + 1] - u[a + 1] * t[a]]; };
  for (const k of CURVATURES) for (const shape of ['arc', 'hump'] as const) {
    const fan = fanOf(shape, k);
    for (let i = 1; i < N; i++) {
      const a = normal(fan, i - 1), b = normal(fan, i), between = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      expect(between, `${shape}, k ${k}, ruling ${i}`).toBeCloseTo(Math.abs(SHAPES[shape].turns[i]), 8);
    }
  }
});

test('with the apex far away the fan is the chain swept along the spine', () => {
  for (const k of [-1e-8, 1e-8]) for (const shape of ['arc', 'hump'] as const) {
    const fan = fanOf(shape, k), { x, z } = SHAPES[shape];
    for (let i = 0; i <= N; i += 4) for (const Y of [0, 300, 800]) expect(dist(at(fan, i * SEG, Y), [x[i], Y, z[i]]), `${shape}, k ${k}, point ${i}, Y ${Y}`).toBeLessThan(0.01);
  }
});

test('beyond the last ruling the sheet carries straight on', () => {
  const fan = fanOf('hump', -1 / 400), apexY = BASE - 400; // apex above; a point above the base line at the free edge lies beyond the last ruling
  const X = 600, Y = 60, angle = Math.atan(X / (Y - apexY));
  expect(angle).toBeGreaterThan(fan.phi[N]);
  const p = at(fan, X, Y), a = (N - 1) * 3, u = fan.u, t = fan.t;
  const n = [u[a + 1] * t[a + 2] - u[a + 2] * t[a + 1], u[a + 2] * t[a] - u[a] * t[a + 2], u[a] * t[a + 1] - u[a + 1] * t[a]];
  expect(Math.abs(p[0] * n[0] + (p[1] - apexY) * n[1] + p[2] * n[2])).toBeLessThan(1e-8); // in the last wedge's plane
  expect(dist(p, [0, apexY, 0])).toBeCloseTo(Math.hypot(X, Y - apexY), 8);
});
