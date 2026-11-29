import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1200, height: 1500 } });

interface Rect { x: number; y: number; width: number; height: number }
async function open(page: Page): Promise<Rect> {
  await page.goto(`${STAND}/index.html`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => window.stand.sheetRect());
}
async function drag(page: Page, from: [number, number], to: [number, number], steps = 30) {
  const r = await page.evaluate(() => window.stand.sheetRect());
  await page.mouse.move(r.x + from[0], r.y + from[1]); await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.waitForTimeout(8); await page.mouse.move(r.x + from[0] + ((to[0] - from[0]) * i) / steps, r.y + from[1] + ((to[1] - from[1]) * i) / steps); }
  await page.waitForTimeout(8); await page.mouse.up();
  await expect(ui(page, 'status')).toHaveText(/^gesture: (flipped|returned)$/);
}
const ui = (page: Page, name: string) => page.locator(`[data-ui=${name}]`);
const file = (set: string, id: string) => path.resolve('stand/data', set, `${id}.json`);
const read = (set: string, id: string) => JSON.parse(fs.readFileSync(file(set, id), 'utf8'));
const saved = (page: Page) => page.evaluate(() => window.stand.saved);
const cleanup: string[] = [];
async function save(page: Page) {
  await ui(page, 'save').click();
  await expect(ui(page, 'status')).toHaveText('saved');
  const all = await saved(page);
  for (const s of all) { cleanup.push(file('recordings', s.recordingId), file('reviews', s.reviewId)); }
  return all[all.length - 1];
}
test.afterEach(() => { for (const f of cleanup.splice(0)) fs.rmSync(f, { force: true }); });

test('sliders are generated from the model params, and their values go into the review', async ({ page }) => {
  await open(page);
  for (const [key, value] of [['radius', '40'], ['stiffness', '120'], ['damping', '18'], ['flipSpeed', '1.2']]) await expect(page.locator(`[data-param=${key}]`)).toHaveValue(value);
  await page.locator('[data-param=radius]').fill('150');
  await drag(page, [580, 700], [60, 640]);
  const s = await save(page);
  expect(read('reviews', s.reviewId).model).toEqual({ name: 'curl', values: { radius: 150, stiffness: 120, damping: 18, flipSpeed: 1.2 } });
});

test('gesture, answers, save: one recording and one review on disk', async ({ page }) => {
  await open(page);
  await expect(ui(page, 'save')).toBeDisabled();
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'expected-yes').click(); await ui(page, 'natural-4').click(); await ui(page, 'note').fill('edge grab feels fine');
  const s = await save(page);
  const rec = read('recordings', s.recordingId), review = read('reviews', s.reviewId);
  expect(rec.expectedFlip).toBe(true);
  expect(rec.events.length).toBeGreaterThan(10);
  expect(review).toMatchObject({ recordingId: rec.id, outcome: 'flipped', natural: 4, note: 'edge grab feels fine' });
  await expect(page.locator(`[data-ui=recordings] [data-id="${rec.id}"]`)).toBeVisible();
  await expect(ui(page, 'save')).toBeDisabled(); // nothing pending any more
});

test('answers are optional', async ({ page }) => {
  await open(page);
  await drag(page, [580, 700], [540, 700], 6);
  const s = await save(page);
  expect(read('recordings', s.recordingId).expectedFlip).toBeNull();
  expect(read('reviews', s.reviewId)).toMatchObject({ outcome: 'returned', natural: null, note: '' });
});

test('replay re-runs a saved gesture on the current values and saves a second review', async ({ page }) => {
  await open(page);
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'expected-yes').click();
  const first = await save(page);
  await page.locator('[data-param=radius]').fill('120');
  await page.locator(`[data-ui=recordings] [data-id="${first.recordingId}"] [data-ui=replay]`).click();
  await expect(ui(page, 'status')).toHaveText(/^replay: (flipped|returned)$/, { timeout: 20000 }); // a replay runs in real time
  await ui(page, 'natural-2').click();
  const second = await save(page);
  expect(second.recordingId).toBe(first.recordingId);
  expect(second.reviewId).not.toBe(first.reviewId);
  expect(read('reviews', second.reviewId)).toMatchObject({ recordingId: first.recordingId, natural: 2, model: { name: 'curl', values: { radius: 120 } } });
});

test('a failed save is reported and can be retried without losing the gesture', async ({ page }) => {
  await open(page);
  let failed = false;
  await page.route('**/__stand/recordings', async route => { if (route.request().method() === 'POST' && !failed) { failed = true; await route.abort(); } else await route.continue(); });
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'natural-5').click();
  await ui(page, 'save').click();
  await expect(ui(page, 'status')).toHaveText(/^not saved: /);
  await expect(ui(page, 'save')).toBeEnabled();
  const s = await save(page); // second attempt
  expect(read('reviews', s.reviewId).natural).toBe(5);
  expect((await saved(page)).length).toBe(1);
});

test('presets are remembered', async ({ page }) => {
  await open(page);
  await page.locator('[data-param=radius]').fill('77');
  await ui(page, 'preset-name').fill('soft'); await ui(page, 'preset-save').click();
  await page.reload();
  await page.waitForFunction(() => document.title === 'ready');
  await expect(page.locator('[data-param=radius]')).toHaveValue('40');
  await ui(page, 'presets').selectOption('soft');
  await expect(page.locator('[data-param=radius]')).toHaveValue('77');
});

test('narrow screen: the page fills the width and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await open(page);
  expect(r.width).toBeGreaterThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const panel = await ui(page, 'model').boundingBox();
  expect(panel!.y).toBeGreaterThan(r.y + r.height); // the panel is under the scene
});

test('touching the page neither scrolls nor selects text', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'real touch input is driven through the Chromium DevTools protocol');
  await page.setViewportSize({ width: 800, height: 600 }); // short: the document scrolls
  const r = await open(page), cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: r.x + x, y: r.y + y }] });
  await touch('touchStart', 300, 300);
  for (let i = 1; i <= 12; i++) { await page.waitForTimeout(8); await touch('touchMove', 300 - i * 5, 300 - i * 18); }
  await touch('touchEnd', 0, 0);
  await expect(ui(page, 'status')).toHaveText(/^gesture: /);
  expect(await page.evaluate(() => [scrollY, getSelection()!.toString()])).toEqual([0, '']);
});

// ---- found by the whole-branch review ----
test('what was rated is what gets saved, even if a slider moves while saving', async ({ page }) => {
  await open(page);
  await page.route('**/__stand/recordings', async route => { if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 800)); await route.continue(); });
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'natural-4').click(); await ui(page, 'note').fill('first');
  await ui(page, 'save').click();
  await page.locator('[data-param=radius]').fill('150'); // while the recording is on its way
  await expect(ui(page, 'status')).toHaveText('saved');
  const s = (await saved(page))[0];
  cleanup.push(file('recordings', s.recordingId), file('reviews', s.reviewId));
  expect(read('reviews', s.reviewId)).toMatchObject({ natural: 4, note: 'first', model: { values: { radius: 40 } } });
});

test('a gesture that failed to save is not replaced by the next touch', async ({ page }) => {
  await open(page);
  let fail = true;
  await page.route('**/__stand/recordings', async route => { if (route.request().method() === 'POST' && fail) await route.abort(); else await route.continue(); });
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'natural-5').click(); await ui(page, 'note').fill('keep me');
  await ui(page, 'save').click();
  await expect(ui(page, 'status')).toHaveText(/^not saved: /);
  // Another gesture and a slider move: the unsaved one must still be there.
  const r = await page.evaluate(() => window.stand.sheetRect());
  await page.mouse.move(r.x + 580, r.y + 700); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up();
  await page.waitForTimeout(700);
  await page.locator('[data-param=radius]').fill('90');
  await expect(ui(page, 'status')).toHaveText(/^not saved: /);
  await expect(ui(page, 'note')).toHaveValue('keep me');
  fail = false;
  const s = await save(page);
  expect(read('reviews', s.reviewId)).toMatchObject({ natural: 5, note: 'keep me', outcome: 'flipped', model: { values: { radius: 40 } } });
  expect((await saved(page)).length).toBe(1);
});

test('an unsaved gesture can be discarded', async ({ page }) => {
  await open(page);
  await page.route('**/__stand/recordings', route => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await drag(page, [580, 700], [60, 640]);
  await ui(page, 'save').click();
  await expect(ui(page, 'status')).toHaveText(/^not saved: /);
  await ui(page, 'discard').click();
  await expect(ui(page, 'save')).toBeDisabled();
  await drag(page, [580, 700], [540, 700], 6); // the stand takes gestures again
});
