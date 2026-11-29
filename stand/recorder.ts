// Turns what the scene reports into the documents the store keeps.
import type { Settled } from '../src/paper';
import { MAX_DURATION_MS, MAX_EVENTS, newId, type DeviceInfo, type Recording, type Review } from './recording';
import type { GestureResult } from './scene';

const device = (): DeviceInfo => ({ ua: navigator.userAgent, dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight } });

/** A finished gesture as a recording. Throws when it is too long to keep. */
export function toRecording(result: GestureResult, expectedFlip: boolean | null): Recording {
  if (result.durationMs > MAX_DURATION_MS) throw new Error('gesture too long to save (over 30 s)');
  if (result.events.length > MAX_EVENTS) throw new Error(`gesture too long to save (over ${MAX_EVENTS} pointer events)`);
  return {
    version: 1, id: newId(), createdAt: new Date().toISOString(), device: device(), sheet: { ...result.sheet },
    events: result.events.map(e => ({ ...e })), durationMs: result.durationMs, expectedFlip,
  };
}

/** One evaluation of a recording against a model with its values. A recording can have many. */
export function toReview(recording: Recording, outcome: Settled, model: string, values: Record<string, number>, perspective: number, natural: number | null, note: string): Review {
  return { version: 1, id: newId(), recordingId: recording.id, createdAt: new Date().toISOString(), model: { name: model, values: { ...values } }, perspective, outcome, natural, note };
}
