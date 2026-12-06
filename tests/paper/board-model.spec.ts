import { test, expect } from '@playwright/test';
import { STEP, defaults, models, type Pointer, type PaperModel } from '../../packages/le-pli/src/paper';

const SHEET = { width: 600, height: 800 };
function board(over: Record<string, number> = {}): PaperModel { const m = models.board(); m.reset(SHEET, { ...defaults(m), ...over }); return m; }
/** Drags from (x0, y) to (x1, y) over `ms`, then lets go and waits up to 5 s. */
function drag(m: PaperModel, x0: number, x1: number, ms: number, y = 400): void {
  const n = Math.round(ms / 1000 / STEP);
  for (let i = 0; i <= n; i++) m.step(STEP, [{ id: 1, x: x0 + ((x1 - x0) * i) / n, y }]);
  for (let i = 0; i < 600 && !m.settled; i++) m.step(STEP, []);
}
/** Largest deviation of the mesh from a flat plane through the spine (a hard sheet never bends). */
function bend(m: PaperModel): number {
  const { cols, rows, positions: p } = m.mesh; let worst = 0;
  for (let r = 0; r < rows; r++) {
    const e = (r * cols + cols - 1) * 3, len = Math.hypot(p[e], p[e + 2]);
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 3, t = c / (cols - 1);
      worst = Math.max(worst, Math.hypot(p[i] - p[e] * t, p[i + 2] - p[e + 2] * t), Math.abs(len - SHEET.width));
    }
  }
  return worst;
}
const edgeAngle = (m: PaperModel): number => { const { cols, positions: p } = m.mesh, e = (cols - 1) * 3; return Math.atan2(p[e + 2], p[e]); };

test('at rest the board lies exactly flat', () => {
  const m = board();
  m.step(STEP, []);
  const { cols, rows, positions: p } = m.mesh;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    expect([p[i], p[i + 1], p[i + 2]]).toEqual([(c * 600) / (cols - 1), (r * 800) / (rows - 1), 0]);
  }
});

test('the edge follows the finger and the board never bends', () => {
  const m = board();
  const fingers: Pointer[] = [{ id: 1, x: 500, y: 300 }];
  for (let i = 0; i < 60; i++) { fingers[0] = { id: 1, x: 500 - (i * 500) / 60, y: 300 }; m.step(STEP, fingers); expect(bend(m)).toBeLessThan(1e-3); } // float32 at 600 units
  for (let i = 0; i < 60; i++) m.step(STEP, fingers); // hold at x = 0: the board stands upright
  expect(edgeAngle(m)).toBeGreaterThan(1.45);
  expect(edgeAngle(m)).toBeLessThan(1.7);
});

test('let go past upright it falls over: flipped', () => {
  const m = board(); drag(m, 500, -150, 600);
  expect(m.settled).toBe('flipped');
});

test('let go short of upright it falls back: returned', () => {
  const m = board(); drag(m, 500, 200, 600);
  expect(m.settled).toBe('returned');
});

test('a flick turns it over even from low', () => {
  const m = board(); drag(m, 560, 330, 60);
  expect(m.settled).toBe('flipped');
});

test('a board flipped over lies flat on the other side', () => {
  const m = board(); drag(m, 500, -300, 500);
  const { cols, positions: p } = m.mesh;
  expect(p[(cols - 1) * 3]).toBeCloseTo(-600, 6);
  for (let i = 2; i < p.length; i += 3) expect(p[i]).toBe(0);
});
