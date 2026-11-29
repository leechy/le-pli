import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = 'http://127.0.0.1:5189';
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
