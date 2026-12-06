import type { Size } from '../capture/types';
import { STEP, type PaperModel, type Pointer, type Settled } from './model';

export interface TimedEvent { t: number; id: number; type: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number }

/** Pointers that are down after applying every event with t <= timeMs, in order of first contact. */
export function pointersAt(events: readonly TimedEvent[], timeMs: number): Pointer[] {
  const down: Pointer[] = [];
  for (const e of events) {
    if (e.t > timeMs) break; // events are in time order
    const i = down.findIndex(p => p.id === e.id);
    if (e.type === 'up' || e.type === 'cancel') { if (i >= 0) down.splice(i, 1); }
    else if (i >= 0) down[i] = { id: e.id, x: e.x, y: e.y };
    else down.push({ id: e.id, x: e.x, y: e.y });
  }
  return down;
}

/** Time of fixed step `n` (1-based), in milliseconds. Live playback and replay must both use this. */
export const stepTime = (n: number): number => n * STEP * 1000;

/** 32-bit FNV-1a over the bytes of the vertex positions, as 8 hex digits. */
export function checksum(positions: Float32Array): string {
  const bytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Runs the model over a whole gesture and on until it settles (at most `settleMs` after the last event).
 * Step n gets the pointers that are down at `stepTime(n)`.
 */
export function run(model: PaperModel, sheet: Size, values: Record<string, number>, events: readonly TimedEvent[], settleMs = 5000):
  { settled: Settled | null; steps: number; checksum: string } {
  model.reset(sheet, values);
  const last = events.length ? events[events.length - 1].t : 0;
  let steps = 0;
  for (;;) {
    const t = stepTime(++steps);
    model.step(STEP, pointersAt(events, t));
    if ((t >= last && model.settled) || t > last + settleMs) break;
  }
  return { settled: model.settled, steps, checksum: checksum(model.mesh.positions) };
}
