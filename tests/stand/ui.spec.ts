import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1200, height: 1500 } });

interface Rect { x: number; y: number; width: number; height: number }
async function open(page: Page, mode: 'play' | 'rate' = 'rate'): Promise<Rect> {
  await page.goto(`${STAND}/index.html`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  if (mode === 'rate') await ui(page, 'mode-rate').click();
  return page.evaluate(() => window.stand.sheetRect());
}
/** A real mouse drag at a human pace. Does not wait for anything afterwards. */
async function drag(page: Page, from: [number, number], to: [number, number], steps = 30) {
  const r = await page.evaluate(() => window.stand.sheetRect());
  await page.mouse.move(r.x + from[0], r.y + from[1]); await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.waitForTimeout(8); await page.mouse.move(r.x + from[0] + ((to[0] - from[0]) * i) / steps, r.y + from[1] + ((to[1] - from[1]) * i) / steps); }
  await page.waitForTimeout(8); await page.mouse.up();
}
/** A drag in Rate mode: waits for the rating window. */
async function gesture(page: Page, from: [number, number] = [580, 700], to: [number, number] = [60, 640], steps = 30) {
  await drag(page, from, to, steps);
  await expect(ui(page, 'rating')).toBeVisible();
  await expect(ui(page, 'outcome')).toHaveText(/^gesture: (flipped|returned|unsettled)$/);
}
const ui = (page: Page, name: string) => page.locator(`[data-ui=${name}]`);
const file = (set: string, id: string) => path.resolve('stand/data', set, `${id}.json`);
const read = (set: string, id: string) => JSON.parse(fs.readFileSync(file(set, id), 'utf8'));
const saved = (page: Page) => page.evaluate(() => window.stand.saved);
const cleanup: string[] = [];
/** Registers every file this session saved for removal, also when the test fails later. */
async function track(page: Page) { for (const s of await saved(page)) cleanup.push(file('recordings', s.recordingId), file('reviews', s.reviewId)); }
async function save(page: Page) {
  await ui(page, 'save').click();
  await expect(ui(page, 'rating')).toBeHidden();
  await track(page);
  const all = await saved(page);
  return all[all.length - 1];
}
const answer = async (page: Page, expected: 'yes' | 'no' = 'yes', natural = 4) => { await ui(page, `expected-${expected}`).click(); await ui(page, `natural-${natural}`).click(); };
test.afterEach(async ({ page }) => { await track(page).catch(() => {}); for (const f of cleanup.splice(0)) fs.rmSync(f, { force: true }); });

test('Play is the default: gestures are not rated and nothing is saved', async ({ page }) => {
  await open(page, 'play');
  await expect(ui(page, 'mode-play')).toHaveClass(/on/);
  await expect(ui(page, 'panel')).toBeVisible();
  await drag(page, [580, 700], [60, 640]);
  await expect.poll(() => page.evaluate(() => window.stand.scene.current), { timeout: 10000 }).toBe(1); // the page turned
  await expect(ui(page, 'rating')).toBeHidden();
  expect(await saved(page)).toEqual([]);
});

test('sliders are generated from the model params, and their values go into the review', async ({ page }) => {
  await open(page, 'play');
  for (const [key, value] of [['radius', '40'], ['stiffness', '120'], ['damping', '18'], ['flipSpeed', '1.2']]) await expect(page.locator(`[data-param=${key}]`)).toHaveValue(value);
  await page.locator('[data-param=radius]').fill('150');
  await ui(page, 'mode-rate').click();
  await gesture(page); await answer(page);
  const s = await save(page);
  expect(read('reviews', s.reviewId).model).toEqual({ name: 'curl', values: { radius: 150, stiffness: 120, damping: 18, flipSpeed: 1.2, pauseMs: 1000 } });
});

test('Rate hides the sliders and names the preset', async ({ page }) => {
  await open(page, 'play');
  await page.locator('[data-param=radius]').fill('77');
  await ui(page, 'preset-name').fill('soft'); await ui(page, 'preset-save').click();
  await ui(page, 'mode-rate').click();
  await expect(ui(page, 'mode-rate')).toHaveClass(/on/);
  await expect(ui(page, 'panel')).toBeHidden();
  await expect(ui(page, 'preset-current')).toHaveText('soft');
  await ui(page, 'mode-play').click();
  await page.locator('[data-param=radius]').fill('78'); // no longer the saved preset
  await ui(page, 'mode-rate').click();
  await expect(ui(page, 'preset-current')).toHaveText('custom');
});

test('Rate: a gesture opens the rating window and blocks the page', async ({ page }) => {
  await open(page);
  await gesture(page);
  await expect(ui(page, 'outcome')).toHaveText('gesture: flipped');
  // Another drag on the page while the window is open does nothing.
  await drag(page, [580, 700], [60, 640], 10);
  await page.waitForTimeout(500);
  await expect(ui(page, 'rating')).toBeVisible();
  await expect(ui(page, 'outcome')).toHaveText('gesture: flipped');
  expect(await page.evaluate(() => window.stand.scene.liveEvents())).toBeNull();
});

test('Save needs both answers', async ({ page }) => {
  await open(page);
  await gesture(page);
  await expect(ui(page, 'save')).toBeDisabled();
  await ui(page, 'expected-yes').click();
  await expect(ui(page, 'save')).toBeDisabled();
  await ui(page, 'natural-3').click();
  await expect(ui(page, 'save')).toBeEnabled();
});

test('Save writes one recording and one review, closes the window and resets to the first page', async ({ page }) => {
  await open(page);
  await gesture(page);
  await answer(page, 'yes', 4); await ui(page, 'note').fill('edge grab feels fine');
  const s = await save(page);
  const rec = read('recordings', s.recordingId), review = read('reviews', s.reviewId);
  expect(rec.expectedFlip).toBe(true);
  expect(rec.events.length).toBeGreaterThan(10);
  expect(review).toMatchObject({ recordingId: rec.id, outcome: 'flipped', natural: 4, note: 'edge grab feels fine' });
  expect(await page.evaluate(() => window.stand.scene.current)).toBe(0);
  await expect(page.locator(`[data-ui=recordings] [data-id="${rec.id}"]`)).toBeVisible();
  await gesture(page, [580, 700], [540, 700], 6); // the page takes gestures again
  await expect(ui(page, 'outcome')).toHaveText('gesture: returned');
  await expect(ui(page, 'note')).toHaveValue(''); // a fresh window
});

test('Cancel writes nothing and frees the page', async ({ page }) => {
  await open(page);
  const writes: string[] = [];
  page.on('request', r => { if (r.method() === 'POST') writes.push(r.url()); });
  await gesture(page); await answer(page);
  await ui(page, 'cancel').click();
  await expect(ui(page, 'rating')).toBeHidden();
  expect(await saved(page)).toEqual([]);
  expect(writes).toEqual([]); // nothing was sent to the store
  expect(await page.evaluate(() => window.stand.scene.current)).toBe(0);
  await gesture(page, [580, 700], [540, 700], 6);
});

test('a failed save keeps the window with the error and a retry', async ({ page }) => {
  await open(page);
  let failed = false;
  await page.route('**/__stand/recordings', async route => { if (route.request().method() === 'POST' && !failed) { failed = true; await route.abort(); } else await route.continue(); });
  await gesture(page);
  await answer(page, 'no', 5); await ui(page, 'note').fill('keep me');
  await ui(page, 'save').click();
  await expect(ui(page, 'error')).toHaveText(/^not saved: /);
  await expect(ui(page, 'rating')).toBeVisible();
  await expect(ui(page, 'save')).toHaveText('retry');
  await expect(ui(page, 'note')).toHaveValue('keep me');
  const s = await save(page); // second attempt
  expect(read('reviews', s.reviewId)).toMatchObject({ natural: 5, note: 'keep me' });
  expect(read('recordings', s.recordingId).expectedFlip).toBe(false);
  expect((await saved(page)).length).toBe(1);
});

test('switching mode while the window is open keeps the gesture', async ({ page }) => {
  await open(page);
  await gesture(page); await answer(page, 'yes', 2);
  await ui(page, 'mode-play').click({ force: true });
  await expect(ui(page, 'rating')).toBeVisible();
  await expect(ui(page, 'mode-rate')).toHaveClass(/on/);
  const s = await save(page);
  expect(read('reviews', s.reviewId).natural).toBe(2);
});

test('the window survives a resize', async ({ page }) => {
  await open(page);
  await gesture(page); await answer(page, 'yes', 3); await ui(page, 'note').fill('resized');
  await page.setViewportSize({ width: 1000, height: 1400 });
  await page.waitForTimeout(400);
  await expect(ui(page, 'rating')).toBeVisible();
  await expect(ui(page, 'note')).toHaveValue('resized');
  const s = await save(page);
  expect(read('reviews', s.reviewId)).toMatchObject({ natural: 3, note: 'resized', outcome: 'flipped' });
});

test('replay in Rate ends in the same window with the expectation locked', async ({ page }) => {
  test.slow(); // a replay runs in real time, and here with no graphics card
  await open(page);
  await gesture(page); await answer(page, 'yes', 4);
  const first = await save(page);
  await page.locator(`[data-ui=recordings] [data-id="${first.recordingId}"] [data-ui=replay]`).click();
  await expect(ui(page, 'outcome')).toHaveText(/^replay: (flipped|returned|unsettled)$/, { timeout: 60000 });
  await expect(ui(page, 'expected-yes')).toBeDisabled();
  await expect(ui(page, 'expected-yes')).toHaveClass(/on/);
  await expect(ui(page, 'save')).toBeDisabled();
  await ui(page, 'natural-2').click();
  const second = await save(page);
  expect(second.recordingId).toBe(first.recordingId);
  expect(second.reviewId).not.toBe(first.reviewId);
  expect(read('reviews', second.reviewId)).toMatchObject({ recordingId: first.recordingId, natural: 2 });
});

test('what was rated is what gets saved, even if the values change while saving', async ({ page }) => {
  await open(page);
  await page.route('**/__stand/recordings', async route => { if (route.request().method() === 'POST') await new Promise(r => setTimeout(r, 800)); await route.continue(); });
  await gesture(page); await answer(page, 'yes', 4); await ui(page, 'note').fill('first');
  await ui(page, 'save').click();
  await page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('[data-param=radius]')!; i.value = '150'; i.dispatchEvent(new Event('input', { bubbles: true })); }); // while the request is on its way
  await expect(ui(page, 'rating')).toBeHidden();
  await track(page);
  const s = (await saved(page))[0];
  expect(read('reviews', s.reviewId)).toMatchObject({ natural: 4, note: 'first', model: { values: { radius: 40 } } });
});

test('presets are remembered', async ({ page }) => {
  await open(page, 'play');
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
  const r = await open(page, 'play');
  expect(r.width).toBeGreaterThanOrEqual(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const panel = await ui(page, 'model').boundingBox();
  expect(panel!.y).toBeGreaterThan(r.y + r.height); // the panel is under the scene
  // The rating window fits the narrow screen too.
  await ui(page, 'mode-rate').click();
  await gesture(page, [r.width - 20, r.height - 80], [30, r.height - 120]);
  const box = (await ui(page, 'rating').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test('touching the page neither scrolls nor selects text', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'real touch input is driven through the Chromium DevTools protocol');
  await page.setViewportSize({ width: 800, height: 600 }); // short: the document scrolls
  const r = await open(page), cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: r.x + x, y: r.y + y }] });
  await touch('touchStart', 300, 300);
  for (let i = 1; i <= 12; i++) { await page.waitForTimeout(8); await touch('touchMove', 300 - i * 5, 300 - i * 18); }
  await touch('touchEnd', 0, 0);
  await expect(ui(page, 'outcome')).toHaveText(/^gesture: /);
  expect(await page.evaluate(() => [scrollY, getSelection()!.toString()])).toEqual([0, '']);
});

test('the rod model: paper presets, its own sliders and the side view', async ({ page }) => {
  await open(page, 'play');
  await expect(ui(page, 'side-view')).toBeHidden();
  await ui(page, 'model').selectOption('rod');
  await expect(page.locator('[data-param=thickness]')).toHaveValue('0.6');
  await ui(page, 'presets').selectOption('paper: card');
  await expect(page.locator('[data-param=thickness]')).toHaveValue('1');
  await expect(ui(page, 'preset-current')).toHaveText('paper: card');
  await ui(page, 'side').check();
  await expect(ui(page, 'side-view')).toBeVisible();
  // While the finger pushes the page, the side view shows the sheet off the page's surface.
  const r = await page.evaluate(() => window.stand.sheetRect());
  await page.mouse.move(r.x + 380, r.y + 400); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.waitForTimeout(8); await page.mouse.move(r.x + 380 - i * 3, r.y + 400); }
  await page.waitForTimeout(150);
  const height = await page.evaluate(() => { let top = 0; const p = window.stand.scene.model.section!.points; for (let i = 1; i < p.length; i += 2) top = Math.max(top, p[i]); return top; });
  expect(height).toBeGreaterThan(10);
  const inked = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('[data-ui=side-view]')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 1] < 80 && d[i + 2] < 80) dark++; return dark; });
  expect(inked).toBeGreaterThan(200); // the sheet's line is drawn
  await page.mouse.up();
  // The curl model has no cross-section: the view hides itself.
  await ui(page, 'model').selectOption('curl');
  await expect(ui(page, 'side-view')).toBeHidden();
});

test('the pause after letting go is a setting of the stand and is saved with the review', async ({ page }) => {
  await open(page, 'play');
  await ui(page, 'pause').fill('300');
  expect(await page.evaluate(() => window.stand.scene.pauseMs)).toBe(300);
  await ui(page, 'mode-rate').click();
  await gesture(page); await answer(page);
  const s = await save(page);
  expect(read('reviews', s.reviewId).model.values.pauseMs).toBe(300);
});
