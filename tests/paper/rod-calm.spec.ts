import { test, expect } from '@playwright/test';
import { STEP, PAPERS, defaults, models, stepTime } from '../../packages/le-pli/src/paper';

// Paper, not rubber: moved to and fro in the hand it goes with the hand, and once the hand is still it is soon still.
const at = (way: readonly (readonly [number, number])[], t: number): number => {
  for (let i = 1; i < way.length; i++) if (t <= way[i][0]) return way[i - 1][1] + ((way[i][1] - way[i - 1][1]) * (t - way[i - 1][0])) / (way[i][0] - way[i - 1][0]);
  return way[way.length - 1][1];
};
const WAYS = {
  'to the spine': [[0, 400], [900, 0]],
  'over the spine': [[0, 400], [900, -200]],
  'over and back': [[0, 400], [900, -100], [1300, 120]],
  'to and fro': [[0, 400], [700, -150], [1000, 150], [1300, -150], [1600, 150], [1900, -150], [2200, 0]],
  'to and fro by the edge': [[0, 585], [700, -150], [1000, 150], [1300, -150], [1600, 150], [1900, 0]],
} as const;

for (const paper of Object.keys(PAPERS) as (keyof typeof PAPERS)[]) for (const [name, way] of Object.entries(WAYS)) {
  test(`${paper}, ${name}: it goes with the hand and comes to rest in it`, () => {
    const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...PAPERS[paper] });
    const end = way[way.length - 1][0]; let before: Float32Array | null = null, moving = 0, late = 0;
    for (let n = 1; stepTime(n) < end + 2500; n++) {
      const t = stepTime(n); m.step(STEP, [{ id: 1, x: at(way, t), y: 400 }]);
      const p = m.section!.points;
      if (before) for (let i = 0; i < p.length; i += 2) {
        const v = Math.hypot(p[i] - before[i], p[i + 1] - before[i + 1]) / STEP;
        if (t > 100 && t < end) moving = Math.max(moving, v); else if (t > end + 1200) late = Math.max(late, v);
      }
      before = Float32Array.from(p);
    }
    // The hand goes at up to 1000 px/s here, and the sheet rolls over round it. (Held by its very edge it is swung
    // further. The first 100 ms are the press: the sheet springs up into its hump.)
    // A card is another matter: it snaps straight as it comes off the finger, and then its edge is the end of a long
    // stiff lever in the hand. What counts there is that it stops when the hand does.
    // (Book is firm too: what stands out of the hand swings with it as one piece.)
    if (paper !== 'card') expect(moving).toBeLessThan(name.endsWith('edge') ? 4500 : paper === 'book' ? 3500 : 2500);
    expect(late).toBeLessThan(60); // (a soft page still sinks a little, ever slower)
  });
}

test('the papers differ in stiffness: magazine, then book, then card', () => {
  // How far the sheet is bent, in degrees from the spine to the free edge, with the hand a third of a page past the spine.
  const bent = (paper: keyof typeof PAPERS): number => {
    const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...PAPERS[paper] });
    for (let n = 1; stepTime(n) < 1800; n++) m.step(STEP, [{ id: 1, x: at([[0, 400], [1000, -200]], stepTime(n)), y: 400 }]);
    const p = m.section!.points; let sum = 0;
    for (let i = 2; i < p.length - 2; i += 2) {
      const a = Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2]), b = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
      sum += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    }
    return (sum * 180) / Math.PI;
  };
  const magazine = bent('magazine'), book = bent('book'), card = bent('card');
  expect(book).toBeLessThan(magazine - 10);
  expect(card).toBeLessThan(book / 2);
});

test('paper slides through the hand at the spine: it is not kept bent into a loop', () => {
  for (const paper of Object.keys(PAPERS) as (keyof typeof PAPERS)[]) {
    const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...PAPERS[paper] });
    // Brought to the spine and held there: how much paper there is between the spine and the finger, against the way.
    for (let n = 1; stepTime(n) < 1700; n++) m.step(STEP, [{ id: 1, x: at([[0, 400], [900, 0]], stepTime(n)), y: 400 }]);
    const p = m.section!.points, f = m.section!.finger!; let length = 0, upTo = 0, near = Infinity;
    for (let i = 2; i < p.length; i += 2) {
      length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const d = Math.hypot(p[i] - f.x, p[i + 1] - (f.z - f.radius)); if (d < near) { near = d; upTo = length; }
    }
    expect(upTo / Math.hypot(f.x, f.z), paper).toBeLessThan(1.8);
  }
});

test('with the other half raised, paper slides through the hand too as the page is taken back', () => {
  for (const paper of ['magazine', 'book', 'card'] as const) {
    const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...PAPERS[paper] }, { opening: (105 * Math.PI) / 180 });
    // To the raised half and half way back, then held there: the hand does not stay clamped on the free edge.
    for (let n = 1; stepTime(n) < 2000; n++) m.step(STEP, [{ id: 1, x: at([[0, 400], [900, 20], [1500, 300]], stepTime(n)), y: 400 }]);
    const p = m.section!.points, f = m.section!.finger!; let length = 0, upTo = 0, near = Infinity;
    for (let i = 2; i < p.length; i += 2) {
      length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const d = Math.hypot(p[i] - f.x, p[i + 1] - (f.z - f.radius)); if (d < near) { near = d; upTo = length; }
    }
    expect(upTo / Math.hypot(f.x, f.z), paper).toBeLessThan(1.7);
  }
});
