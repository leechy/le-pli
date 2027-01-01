import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1000, height: 1900 } });

interface Rect { x: number; y: number; width: number; height: number }
async function open(page: Page): Promise<Rect> {
  await page.goto(`${STAND}/index.html?bare`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => window.stand.sheetRect());
}
/** A real mouse drag at a human pace (about 8 ms per step), then waits for the gesture to be reported. */
async function drag(page: Page, r: Rect, from: [number, number], to: [number, number], steps = 30) {
  await page.mouse.move(r.x + from[0], r.y + from[1]); await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(8);
    await page.mouse.move(r.x + from[0] + ((to[0] - from[0]) * i) / steps, r.y + from[1] + ((to[1] - from[1]) * i) / steps);
  }
  await page.waitForTimeout(8); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.stand.gestures.length)).toBeGreaterThan(0);
}
const cleanup: string[] = [];
test.afterEach(() => { for (const f of cleanup.splice(0)) fs.rmSync(f, { force: true }); });

test('a gesture becomes a valid recording', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  const out = await page.evaluate(() => {
    const s = window.stand, rec = s.toRecording(s.gestures[0], true);
    return { reason: s.validateRecording(rec), rec };
  });
  expect(out.reason).toBeNull();
  expect(out.rec.expectedFlip).toBe(true);
  expect(out.rec.events[0].t).toBe(0);
  expect(out.rec.events.every((e, i, a) => i === 0 || e.t >= a[i - 1].t)).toBe(true);
  expect(out.rec.sheet).toEqual({ width: 600, height: 800 });
  expect(out.rec.device.dpr).toBeGreaterThan(0);
});

test('a saved recording replays with the same outcome', async ({ page }) => {
  test.slow(); // a replay runs in real time, and here with no graphics card
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  const out = await page.evaluate(async () => {
    const s = window.stand, live = s.gestures[0], rec = s.toRecording(live, null);
    await s.store.saveRecording(rec);
    const loaded = (await s.store.listRecordings()).find(x => x.id === rec.id)!;
    s.scene.reset();
    const played = await s.scene.play(loaded.events);
    return { id: rec.id, live: [live.settled, live.checksum], played: [played.settled, played.checksum] };
  });
  cleanup.push(path.resolve('stand/data/recordings', `${out.id}.json`));
  expect(out.played).toEqual(out.live);
});

test('pointercancel is recorded and the gesture still replays', async ({ page }) => {
  const r = await open(page);
  await page.mouse.move(r.x + 580, r.y + 700); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.waitForTimeout(8); await page.mouse.move(r.x + 580 - i * 18, r.y + 700 - i * 2); }
  // The browser takes the gesture away (a system swipe, a scroll): it must count as lifting the finger.
  await page.evaluate(() => {
    const last = window.stand.scene.liveEvents()!.at(-1)!;
    document.getElementById('scene')!.dispatchEvent(new PointerEvent('pointercancel', { pointerId: last.id, bubbles: true, clientX: 0, clientY: 0 }));
  });
  await expect.poll(() => page.evaluate(() => window.stand.gestures.length)).toBe(1);
  await page.mouse.up();
  const out = await page.evaluate(() => { const s = window.stand, g = s.gestures[0]; return { last: g.events.at(-1)!.type, live: [g.settled, g.checksum], rerun: s.rerun(g.events) }; });
  expect(out.last).toBe('cancel');
  expect([out.rerun.settled, out.rerun.checksum]).toEqual(out.live);
});

test('two fingers are both in the recording, and the first may lift first', async ({ page }) => {
  const r = await open(page);
  await page.evaluate(async rect => {
    const host = document.getElementById('scene')!;
    const fire = (type: string, id: number, x: number, y: number) => host.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, clientX: rect.x + x, clientY: rect.y + y, pressure: 0.5 }));
    const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
    fire('pointerdown', 21, 580, 700); await wait(30);
    fire('pointerdown', 22, 300, 200); await wait(30);
    for (let i = 1; i <= 10; i++) { fire('pointermove', 21, 580 - i * 50, 700); await wait(16); }
    fire('pointerup', 21, 80, 700); await wait(60);
    fire('pointermove', 22, 310, 210); await wait(30);
    fire('pointerup', 22, 310, 210);
  }, r);
  await expect.poll(() => page.evaluate(() => window.stand.gestures.length)).toBe(1);
  const g = await page.evaluate(() => window.stand.gestures[0]);
  expect([...new Set(g.events.map(e => e.id))].sort()).toEqual([21, 22]);
  expect(g.events.at(-1)).toMatchObject({ id: 22, type: 'up' });
  expect(g.settled).toBe('flipped');
});

test('a gesture over 30 s is not turned into a recording', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [540, 700], 4);
  const message = await page.evaluate(() => { try { window.stand.toRecording({ ...window.stand.gestures[0], durationMs: 31000 }, null); return 'no error'; } catch (e) { return (e as Error).message; } });
  expect(message).toContain('too long');
});

test('a replay under other values is a new review of the same recording', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  const out = await page.evaluate(() => {
    const s = window.stand, rec = s.toRecording(s.gestures[0], true);
    const a = s.toReview(rec, 'flipped', 'curl', { radius: 40 }, 0.4, 4, 'ok'), b = s.toReview(rec, 'returned', 'curl', { radius: 150 }, 0.4, null, '');
    return { rec: rec.id, a, b, reasons: [s.validateReview(a), s.validateReview(b)] };
  });
  expect(out.reasons).toEqual([null, null]);
  expect(out.a.recordingId).toBe(out.rec); expect(out.b.recordingId).toBe(out.rec);
  expect(out.a.id).not.toBe(out.b.id);
  expect(out.b.model).toEqual({ name: 'curl', values: { radius: 150 } });
});
