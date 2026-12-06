// Data kept by the stand. A gesture (Recording) and its evaluation against a model (Review) are stored apart:
// the intent belongs to the gesture, the "does it feel natural" rating to the pair gesture + model with its values.
import type { Size } from '../packages/le-pli/src/capture/types';

export interface PointerEventRecord {
  /** Milliseconds since the first event of the gesture. */
  t: number;
  id: number;
  type: 'down' | 'move' | 'up' | 'cancel';
  /** Sheet coordinates: CSS pixels from the page's top-left corner. */
  x: number;
  y: number;
  pointerType: string;
  pressure: number;
}
export interface DeviceInfo { ua: string; dpr: number; viewport: Size }
export interface Recording {
  version: 1; id: string; createdAt: string; device: DeviceInfo; sheet: Size;
  events: PointerEventRecord[]; durationMs: number;
  /** Did the person expect the page to turn? null = not answered. */
  expectedFlip: boolean | null;
}
export interface Review {
  version: 1; id: string; recordingId: string; createdAt: string;
  model: { name: string; values: Record<string, number> };
  perspective: number;
  /** What the model did. `unsettled`: the sheet had not come to rest 5 s after the last event. */
  outcome: 'flipped' | 'returned' | 'unsettled';
  /** 1..5, null = not rated. */
  natural: number | null;
  note: string;
}
export interface CheckReport { version: 1; id: string; createdAt: string; device: DeviceInfo; results: Record<string, unknown> }

export const MAX_DURATION_MS = 30000;
export const MAX_EVENTS = 8000;
const ID = /^[a-z0-9-]{1,64}$/;

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const keys = (o: Obj, allowed: string[], what: string): string | null => {
  for (const k of allowed) if (!(k in o)) return `${what}: missing "${k}"`;
  for (const k of Object.keys(o)) if (!allowed.includes(k)) return `${what}: unexpected "${k}"`;
  return null;
};
const size = (v: unknown, what: string): string | null =>
  isObj(v) && num(v.width) && num(v.height) && v.width > 0 && v.height > 0 && v.width <= 20000 && v.height <= 20000 ? keys(v, ['width', 'height'], what) : `${what}: not a size (0 < side <= 20000)`;
function device(v: unknown): string | null {
  if (!isObj(v)) return 'device: not an object';
  return keys(v, ['ua', 'dpr', 'viewport'], 'device') ?? (typeof v.ua !== 'string' || v.ua.length > 512 ? 'device.ua: must be a string of at most 512 characters' : !num(v.dpr) || v.dpr <= 0 || v.dpr > 16 ? 'device.dpr: out of range' : size(v.viewport, 'device.viewport'));
}
function head(v: Obj): string | null {
  if (v.version !== 1) return 'version: must be 1';
  if (typeof v.id !== 'string' || !ID.test(v.id)) return 'id: must match [a-z0-9-]{1,64}';
  if (typeof v.createdAt !== 'string' || v.createdAt.length > 40 || Number.isNaN(Date.parse(v.createdAt))) return 'createdAt: not a date';
  return null;
}

/** null when valid, else the reason. */
export function validateRecording(v: unknown): string | null {
  if (!isObj(v)) return 'recording: not an object';
  const shape = keys(v, ['version', 'id', 'createdAt', 'device', 'sheet', 'events', 'durationMs', 'expectedFlip'], 'recording') ?? head(v) ?? device(v.device) ?? size(v.sheet, 'sheet');
  if (shape) return shape;
  if (!Array.isArray(v.events) || v.events.length === 0) return 'events: must be a non-empty array';
  if (v.events.length > MAX_EVENTS) return `events: more than ${MAX_EVENTS}`;
  if (!num(v.durationMs) || v.durationMs < 0) return 'durationMs: not a number';
  if (v.durationMs > MAX_DURATION_MS) return 'durationMs: gesture too long (over 30 s)';
  // Replay walks the events in order and runs the model up to the last one: times must be ordered and bounded.
  let last = 0;
  for (const [i, e] of v.events.entries()) {
    if (!isObj(e)) return `events[${i}]: not an object`;
    const bad = keys(e, ['t', 'id', 'type', 'x', 'y', 'pointerType', 'pressure'], `events[${i}]`);
    if (bad) return bad;
    if (!num(e.t) || e.t < 0 || !num(e.id) || !num(e.x) || !num(e.y) || !num(e.pressure)) return `events[${i}]: bad field`;
    if (Math.abs(e.x) > 1e5 || Math.abs(e.y) > 1e5) return `events[${i}]: coordinates out of range`;
    if (typeof e.pointerType !== 'string' || e.pointerType.length > 16) return `events[${i}].pointerType: must be a short string`;
    if (!['down', 'move', 'up', 'cancel'].includes(e.type as string)) return `events[${i}].type: unknown`;
    if (e.t < last) return `events[${i}].t: events must be in time order`;
    if (e.t > v.durationMs) return `events[${i}].t: after the end of the gesture`;
    last = e.t;
  }
  if (v.expectedFlip !== null && typeof v.expectedFlip !== 'boolean') return 'expectedFlip: must be true, false or null';
  return null;
}

export function validateReview(v: unknown): string | null {
  if (!isObj(v)) return 'review: not an object';
  const shape = keys(v, ['version', 'id', 'recordingId', 'createdAt', 'model', 'perspective', 'outcome', 'natural', 'note'], 'review') ?? head(v);
  if (shape) return shape;
  if (typeof v.recordingId !== 'string' || !ID.test(v.recordingId)) return 'recordingId: must match [a-z0-9-]{1,64}';
  if (!isObj(v.model) || typeof v.model.name !== 'string' || !isObj(v.model.values) || !Object.values(v.model.values).every(num)) return 'model: needs a name and numeric values';
  if (!num(v.perspective)) return 'perspective: not a number';
  if (v.outcome !== 'flipped' && v.outcome !== 'returned' && v.outcome !== 'unsettled') return 'outcome: must be flipped, returned or unsettled';
  if (v.natural !== null && !(num(v.natural) && Number.isInteger(v.natural) && v.natural >= 1 && v.natural <= 5)) return 'natural: must be 1..5 or null';
  if (typeof v.note !== 'string' || v.note.length > 2000) return 'note: must be a string of at most 2000 characters';
  return null;
}

export function validateCheck(v: unknown): string | null {
  if (!isObj(v)) return 'check: not an object';
  return keys(v, ['version', 'id', 'createdAt', 'device', 'results'], 'check') ?? head(v) ?? device(v.device) ?? (isObj(v.results) ? null : 'results: not an object');
}
