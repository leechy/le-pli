// A fingerprint of what the rod model does to a scripted gesture: used to prove that a change left old behaviour alone.
import { STEP, checksum, defaults, models, pointersAt, stepTime } from '../../packages/le-pli/src/paper';
import { scenarios } from '../../stand/scenarios';

export interface Reference { steps: number; settled: string | null; trail: string }

/** Runs a scenario on a 600 × 800 sheet until the sheet settles (or 5 s past the last event). `trail`: checksum of the whole mesh at every 10th step. */
export function referenceRun(scenario: string, values: Record<string, number>): Reference {
  const m = models.rod(); m.reset({ width: 600, height: 800 }, { ...defaults(m), ...values });
  const events = scenarios[scenario].events, last = events[events.length - 1].t, size = m.mesh.positions.length;
  const kept: Float32Array[] = [];
  let steps = 0;
  for (;;) {
    const t = stepTime(++steps);
    m.step(STEP, pointersAt(events, t));
    if (steps % 10 === 0) kept.push(Float32Array.from(m.mesh.positions));
    if ((t >= last && m.settled) || t > last + 5000) break;
  }
  const all = new Float32Array(kept.length * size);
  kept.forEach((k, i) => all.set(k, i * size));
  return { steps, settled: m.settled, trail: checksum(all) };
}
