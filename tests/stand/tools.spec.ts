import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

test.describe.configure({ mode: 'serial' });
test.setTimeout(120000);

const cleanup: string[] = [];
let n = 0;
/** Writes a synthetic recording (a straight 300 ms drag) straight into stand/data. */
function recording(expectedFlip: boolean | null, to: [number, number] = [60, 640]): string {
  const id = `tool-${Date.now().toString(36)}-${process.pid}-${n++}`, from = [580, 700];
  const events = [{ t: 0, id: 1, type: 'down', x: from[0], y: from[1], pointerType: 'mouse', pressure: 0.5 }];
  for (let i = 1; i <= 30; i++) events.push({ t: i * 10, id: 1, type: 'move', x: from[0] + ((to[0] - from[0]) * i) / 30, y: from[1] + ((to[1] - from[1]) * i) / 30, pointerType: 'mouse', pressure: 0.5 });
  events.push({ t: 300, id: 1, type: 'up', x: to[0], y: to[1], pointerType: 'mouse', pressure: 0 });
  const file = path.resolve('stand/data/recordings', `${id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 1, id, createdAt: new Date().toISOString(), device: { ua: 'test', dpr: 1, viewport: { width: 1000, height: 900 } }, sheet: { width: 600, height: 800 }, events, durationMs: 900, expectedFlip }));
  cleanup.push(file);
  return id;
}
const tool = (script: string, args: string[]) => new Promise<{ code: number; out: string }>(resolve =>
  execFile('node', ['--experimental-strip-types', `stand/tools/${script}`, ...args], { timeout: 100000 }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
    // Node's own notice about running .ts files is not part of the tool's output.
    out: (stdout + stderr).split('\n').filter(l => !/ExperimentalWarning|--trace-warnings/.test(l)).join('\n') })));
test.afterEach(() => { for (const f of cleanup.splice(0)) fs.rmSync(f, { force: true }); });
test.beforeEach(({ browserName }) => test.skip(browserName !== 'chromium', 'the tools start their own browser'));

test('replay prints the outcome and writes a 6×2 filmstrip', async () => {
  const id = recording(true), r = await tool('replay.mjs', [id]);
  expect(r.code).toBe(0);
  expect(r.out).toMatch(new RegExp(`^${id} curl flipped steps=\\d+ checksum=[0-9a-f]{8}$`, 'm'));
  const strip = path.resolve('stand/out', `${id}-curl.png`); cleanup.push(strip);
  const png = PNG.sync.read(fs.readFileSync(strip));
  expect(png.width % 6).toBe(0); expect(png.height % 2).toBe(0);
  expect(png.width / 6).toBeGreaterThanOrEqual(600); // each frame holds the whole sheet
});

test('replay with --set changes the values used', async () => {
  const id = recording(true), a = await tool('replay.mjs', [id]), b = await tool('replay.mjs', [id, '--set', 'radius=150']);
  cleanup.push(path.resolve('stand/out', `${id}-curl.png`));
  const sum = (s: string) => /checksum=([0-9a-f]{8})/.exec(s)![1];
  expect(b.code).toBe(0);
  expect(sum(b.out)).not.toBe(sum(a.out));
});

test('report compares expectation with outcome', async () => {
  const yes = recording(true), no = recording(false), r = await tool('report.mjs', [yes, no]); // both gestures turn the page
  expect(r.code).toBe(0);
  expect(r.out).toMatch(new RegExp(`^${yes} expected=yes got=flipped ok$`, 'm'));
  expect(r.out).toMatch(new RegExp(`^${no} expected=no got=flipped MISMATCH$`, 'm'));
  expect(r.out.trim().split('\n').at(-1)).toBe('1/2');
});

test('unknown id exits with 1', async () => {
  const r = await tool('replay.mjs', ['no-such-recording']);
  expect(r.code).toBe(1);
  expect(r.out).toContain('no-such-recording');
});
