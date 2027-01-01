import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
const DATA = path.resolve('stand/data');
const created: string[] = [];
const file = (set: string, id: string) => path.join(DATA, set, `${id}.json`);
const track = (set: string, id: string) => { created.push(file(set, id)); return id; };
let n = 0;
const uid = () => `test-${Date.now().toString(36)}-${process.pid}-${n++}`;

export const sampleRecording = (id: string, over: Record<string, unknown> = {}) => ({
  version: 1, id, createdAt: '2026-11-29T18:20:00.000Z',
  device: { ua: 'test', dpr: 2, viewport: { width: 412, height: 915 } },
  sheet: { width: 600, height: 800 },
  events: [
    { t: 0, id: 1, type: 'down', x: 540, y: 700, pointerType: 'touch', pressure: 0.5 },
    { t: 16, id: 1, type: 'move', x: 400, y: 690, pointerType: 'touch', pressure: 0.5 },
    { t: 32, id: 1, type: 'up', x: 400, y: 690, pointerType: 'touch', pressure: 0 },
  ],
  durationMs: 840, expectedFlip: true, ...over,
});
const sampleReview = (id: string, recordingId: string) => ({
  version: 1, id, recordingId, createdAt: '2026-11-29T18:21:00.000Z',
  model: { name: 'curl', values: { radius: 40 } }, perspective: 0.4, outcome: 'flipped', natural: 4, note: '',
});

test.afterEach(() => { for (const f of created.splice(0)) fs.rmSync(f, { force: true }); });

test('a valid recording is written to stand/data/recordings/<id>.json', async ({ request }) => {
  const id = track('recordings', uid()), body = sampleRecording(id);
  expect((await request.post(`${STAND}/__stand/recordings`, { data: body })).status()).toBe(204);
  expect(JSON.parse(fs.readFileSync(file('recordings', id), 'utf8'))).toEqual(body);
});

test('an invalid recording is refused with the reason', async ({ request }) => {
  const id = track('recordings', uid()), { events: _omit, ...body } = sampleRecording(id);
  const res = await request.post(`${STAND}/__stand/recordings`, { data: body });
  expect(res.status()).toBe(400);
  expect(await res.text()).toContain('events');
  expect(fs.existsSync(file('recordings', id))).toBe(false);
});

test('a recording longer than 30 s is refused', async ({ request }) => {
  const id = track('recordings', uid());
  expect((await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(id, { durationMs: 30001 }) })).status()).toBe(400);
});

test('an id that is not [a-z0-9-] is refused', async ({ request }) => {
  const res = await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording('../x') });
  expect(res.status()).toBe(400);
  expect(fs.existsSync(path.join(DATA, 'x.json'))).toBe(false);
});

test('GET lists saved recordings newest first', async ({ request }) => {
  const a = track('recordings', uid()), b = track('recordings', uid());
  await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(a, { createdAt: '2031-01-01T00:00:00.000Z' }) });
  await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(b, { createdAt: '2031-01-02T00:00:00.000Z' }) });
  const ids = ((await (await request.get(`${STAND}/__stand/recordings`)).json()) as { id: string }[]).map(r => r.id);
  expect(ids.indexOf(b)).toBe(0);
  expect(ids.indexOf(a)).toBe(1);
});

test('reviews and checks go to their own folders', async ({ request }) => {
  const rid = track('reviews', uid()), cid = track('checks', uid());
  expect((await request.post(`${STAND}/__stand/reviews`, { data: sampleReview(rid, 'some-recording') })).status()).toBe(204);
  expect((await request.post(`${STAND}/__stand/checks`, { data: { version: 1, id: cid, createdAt: '2026-11-29T18:20:00.000Z', device: { ua: 'test', dpr: 1, viewport: { width: 1, height: 1 } }, results: { backend: 'foreign-object' } } })).status()).toBe(204);
  expect(fs.existsSync(file('reviews', rid))).toBe(true);
  expect(fs.existsSync(file('checks', cid))).toBe(true);
});

// ---- found by the whole-branch review ----
const ev = (t: number) => ({ t, id: 1, type: 'move', x: 1, y: 1, pointerType: 'mouse', pressure: 0 });

test('event times must be in order and inside the gesture', async ({ request }) => {
  const unsorted = await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(track('recordings', uid()), { events: [ev(0), ev(50), ev(20)] }) });
  expect(unsorted.status()).toBe(400); expect(await unsorted.text()).toContain('order');
  const late = await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(track('recordings', uid()), { events: [ev(0), ev(3e9)], durationMs: 900 }) });
  expect(late.status()).toBe(400);
});

test('oversized strings and sheets are refused', async ({ request }) => {
  const post = (over: Record<string, unknown>) => request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(track('recordings', uid()), over) });
  expect((await post({ device: { ua: 'x'.repeat(5000), dpr: 2, viewport: { width: 412, height: 915 } } })).status()).toBe(400);
  expect((await post({ sheet: { width: 1e9, height: 1e9 } })).status()).toBe(400);
  expect((await post({ events: [{ ...ev(0), pointerType: 'y'.repeat(1000) }] })).status()).toBe(400);
});

test('an existing file is never overwritten', async ({ request }) => {
  const id = track('recordings', uid());
  expect((await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(id) })).status()).toBe(204);
  expect((await request.post(`${STAND}/__stand/recordings`, { data: sampleRecording(id, { expectedFlip: false }) })).status()).toBe(409);
  expect(JSON.parse(fs.readFileSync(file('recordings', id), 'utf8')).expectedFlip).toBe(true);
});

test('writes from another site are refused', async ({ request }) => {
  // A "simple" cross-site form post needs no CORS preflight: only JSON from the stand's own origin is accepted.
  const id = track('recordings', uid()), body = JSON.stringify(sampleRecording(id));
  expect((await request.post(`${STAND}/__stand/recordings`, { data: body, headers: { 'content-type': 'text/plain' } })).status()).toBe(415);
  expect((await request.post(`${STAND}/__stand/recordings`, { data: body, headers: { 'content-type': 'application/json', origin: 'https://evil.example' } })).status()).toBe(403);
  expect(fs.existsSync(file('recordings', id))).toBe(false);
});
