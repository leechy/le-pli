import { test, expect, type Page } from '@playwright/test';
import { diffRatio, foLimit, fromDataUrl } from '../helpers/diff';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1000, height: 1900 } });

interface Rect { x: number; y: number; width: number; height: number }
async function open(page: Page): Promise<Rect> {
  await page.goto(`${STAND}/index.html?bare`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => window.stand.sheetRect());
}
const shot = (page: Page, r: Rect) => page.screenshot({ clip: r });
const reference = (page: Page) => page.locator('#ref .page').screenshot();
const limit = (browserName: string) => (browserName === 'chromium' ? 0 : foLimit(browserName));
/** A real mouse drag in sheet coordinates, at a human pace (about 8 ms per step). */
async function drag(page: Page, r: Rect, from: [number, number], to: [number, number], steps = 30, release = true) {
  await page.mouse.move(r.x + from[0], r.y + from[1]);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(8);
    await page.mouse.move(r.x + from[0] + ((to[0] - from[0]) * i) / steps, r.y + from[1] + ((to[1] - from[1]) * i) / steps);
  }
  if (release) { await page.waitForTimeout(8); await page.mouse.up(); }
}
const gestures = (page: Page) => page.evaluate(() => window.stand.gestures.length);
const lastGesture = (page: Page) => page.evaluate(() => window.stand.gestures[window.stand.gestures.length - 1]);

test('page at rest looks like plain HTML', async ({ page, browserName }) => {
  const r = await open(page);
  expect(r.width).toBe(600); expect(r.height).toBe(800);
  expect(diffRatio(await shot(page, r), await reference(page))).toBeLessThanOrEqual(limit(browserName));
});

test('no jump when a gesture starts', async ({ page, browserName }) => {
  const r = await open(page), before = await shot(page, r);
  await page.mouse.move(r.x + 580, r.y + 700); await page.mouse.down();
  await page.waitForTimeout(150);
  expect(diffRatio(await shot(page, r), before)).toBeLessThanOrEqual(limit(browserName));
  await page.mouse.up();
});

test('no jump after the sheet returns', async ({ page, browserName }) => {
  const r = await open(page), before = await shot(page, r);
  await drag(page, r, [580, 700], [540, 700], 5, false);
  for (let i = 1; i <= 5; i++) { await page.waitForTimeout(8); await page.mouse.move(r.x + 540 + i * 8, r.y + 700); }
  await page.mouse.up();
  await expect.poll(() => gestures(page)).toBe(1);
  expect((await lastGesture(page)).settled).toBe('returned');
  expect(diffRatio(await shot(page, r), before)).toBeLessThanOrEqual(limit(browserName));
});

test('dragging right-to-left turns the page', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(1);
  expect((await lastGesture(page)).settled).toBe('flipped');
  // The second page is on top now.
  const second = await page.evaluate(() => window.stand.scene.current);
  expect(second).toBe(1);
});

test('the page really bends while it is held', async ({ page }) => {
  const r = await open(page), before = await shot(page, r);
  await drag(page, r, [580, 700], [300, 650], 10, false);
  await page.waitForTimeout(100);
  // The bend alone (the light is almost straight above, so the shadow adds little around the sheet).
  expect(diffRatio(await shot(page, r), before)).toBeGreaterThan(0.02);
  await page.mouse.up();
});

test('coordinates are in sheet pixels', async ({ page }) => {
  const r = await open(page);
  await page.mouse.move(r.x + 300, r.y + 400); await page.mouse.down(); await page.mouse.up();
  await expect.poll(() => gestures(page)).toBe(1);
  const first = (await lastGesture(page)).events[0];
  expect(first.type).toBe('down'); expect(first.t).toBe(0);
  expect(Math.abs(first.x - 300)).toBeLessThanOrEqual(1); expect(Math.abs(first.y - 400)).toBeLessThanOrEqual(1);
});

test('a touch outside the page is not a gesture', async ({ page }) => {
  const r = await open(page);
  await page.mouse.move(r.x - 40, r.y + 400); await page.mouse.down(); await page.mouse.move(r.x - 80, r.y + 400); await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await gestures(page)).toBe(0);
});

test('live gesture and its replay agree', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [200, 600], 25);
  await expect.poll(() => gestures(page)).toBe(1);
  const live = await lastGesture(page);
  const replay = await page.evaluate(g => window.stand.rerun(g.events), live);
  expect({ settled: replay.settled, steps: replay.steps, checksum: replay.checksum }).toEqual({ settled: live.settled, steps: live.steps, checksum: live.checksum });
});

test('play() repeats a recorded gesture on screen', async ({ page }) => {
  test.slow(); // a replay runs in real time, and here with no graphics card
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(1);
  const live = await lastGesture(page);
  const played = await page.evaluate(async g => { window.stand.scene.reset(); return window.stand.scene.play(g.events); }, live);
  expect({ settled: played.settled, checksum: played.checksum }).toEqual({ settled: live.settled, checksum: live.checksum });
});

test('resize during a gesture cancels it', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [300, 650], 10, false);
  await page.setViewportSize({ width: 900, height: 1900 });
  // Wait until the scene has really been laid out for the new width: the sheet (kept near the right edge) moves 100 px left.
  await expect.poll(async () => (await page.evaluate(() => window.stand.sheetRect())).x).toBe(r.x - 100);
  await page.mouse.up();
  await page.waitForTimeout(600);
  expect(await gestures(page)).toBe(0);
  // The scene still works at the new size.
  const r2 = await page.evaluate(() => window.stand.sheetRect());
  await drag(page, r2, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(1);
  expect((await lastGesture(page)).settled).toBe('flipped');
});

test('frameAt is repeatable and shows the bent sheet', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(1);
  const g = await lastGesture(page);
  // A frame from the middle of the drag, whatever its pace was.
  const mid = Math.round((g.events[g.events.length - 1].t * 0.6 * 120) / 1000);
  const [a, b, flat] = await page.evaluate(([e, n]) => [window.stand.scene.frameAt(e, n), window.stand.scene.frameAt(e, n), window.stand.scene.frameAt(e, 0)], [g.events, mid] as const);
  expect(a).toBe(b);
  expect(diffRatio(fromDataUrl(a), fromDataUrl(flat))).toBeGreaterThan(0.01);
});

test('on a narrow host the sheet shrinks to fit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await open(page);
  expect(r.width).toBeLessThanOrEqual(390); expect(r.width).toBeGreaterThanOrEqual(360);
  expect(Math.abs(r.height - (r.width * 4) / 3)).toBeLessThanOrEqual(1);
  await drag(page, r, [r.width - 20, r.height - 80], [30, r.height - 120]);
  await expect.poll(() => gestures(page)).toBe(1);
  expect((await lastGesture(page)).sheet).toEqual({ width: r.width, height: r.height });
});

// ---- found by the whole-branch review ----
test.describe('fractional device pixel ratio', () => {
  test.use({ deviceScaleFactor: 1.25, viewport: { width: 1001, height: 1900 } });
  test('no jump when a gesture starts', async ({ page, browserName }) => {
    const r = await open(page), before = await shot(page, r);
    await page.mouse.move(r.x + 580, r.y + 700); await page.mouse.down();
    await page.waitForTimeout(200);
    // Not pixel-exact here (the fallback capture is rasterised at a fractional scale), but never a visible shift.
    // Measured 2.2% in WebKit after the canvas was snapped to device pixels (5.8% before): what is left is the fallback
    // capture's own rasterisation at a fractional scale, not a shift of the page.
    expect(diffRatio(await shot(page, r), before)).toBeLessThanOrEqual(browserName === 'chromium' ? 0 : 0.03);
    await page.mouse.up();
  });
});

test('a sheet that does not come to rest is reported as unsettled, exactly as a replay reports it', async ({ page }) => {
  test.setTimeout(60000);
  const r = await open(page);
  await page.evaluate(() => window.stand.useValues({ stiffness: 10 }));
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page), { timeout: 20000 }).toBe(1);
  const g = await lastGesture(page);
  expect(g.settled).toBe('unsettled');
  expect(await page.evaluate(() => window.stand.scene.current)).toBe(0); // the page did not turn
  expect((await page.evaluate(e => window.stand.rerun(e, { stiffness: 10 }), g.events)).settled).toBeNull();
});

test('the scene survives a lost WebGL context', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const r = await open(page);
  await page.evaluate(async () => {
    const gl = document.querySelector<HTMLCanvasElement>('#scene canvas')!.getContext('webgl2')!, ext = gl.getExtension('WEBGL_lose_context')!;
    ext.loseContext(); await new Promise(res => setTimeout(res, 200));
    ext.restoreContext(); await new Promise(res => setTimeout(res, 600));
  });
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page), { timeout: 15000 }).toBe(1);
  expect((await lastGesture(page)).settled).toBe('flipped');
  expect(errors).toEqual([]);
});

test('a disabled scene ignores new touches but finishes the gesture in progress', async ({ page }) => {
  const r = await open(page);
  await drag(page, r, [580, 700], [300, 650], 10, false);
  await page.evaluate(() => { window.stand.scene.enabled = false; });
  await page.mouse.up();
  await expect.poll(() => gestures(page)).toBe(1); // the gesture under the finger is finished and reported
  await drag(page, r, [580, 700], [60, 640]);
  await page.waitForTimeout(800);
  expect(await gestures(page)).toBe(1); // a new touch is ignored
  await page.evaluate(() => { window.stand.scene.enabled = true; });
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(2);
});

test('after a gesture that returned, touches do not grab the paper during the pause', async ({ page }) => {
  const r = await open(page);
  await page.evaluate(() => { window.stand.scene.pauseMs = 1000; });
  await drag(page, r, [580, 700], [540, 700], 5);
  await expect.poll(() => gestures(page)).toBe(1);
  expect((await lastGesture(page)).settled).toBe('returned');
  await drag(page, r, [580, 700], [60, 640], 15); // straight away: ignored
  await page.waitForTimeout(300);
  expect(await gestures(page)).toBe(1);
  await page.waitForTimeout(900); // the pause is over
  await drag(page, r, [580, 700], [60, 640]);
  await expect.poll(() => gestures(page)).toBe(2);
});

test('the rod model runs on the scene: a push from the middle turns the page, a short one lies back', async ({ page }) => {
  test.setTimeout(120000); // two full gestures in real time, with a model that costs more per step
  const r = await open(page);
  await page.evaluate(() => window.stand.useModel('rod'));
  await drag(page, r, [380, 400], [20, 400], 60);
  await page.waitForTimeout(250); await page.mouse.move(r.x + 20, r.y + 400);
  await expect.poll(() => gestures(page), { timeout: 15000 }).toBe(1);
  const live = await lastGesture(page);
  expect(live.settled).toBe('flipped');
  const again = await page.evaluate(e => window.stand.rerun(e, {}, 'rod'), live.events);
  expect([again.settled, again.checksum]).toEqual([live.settled, live.checksum]); // live and replay agree for this model too
  await page.evaluate(() => { window.stand.scene.reset(); });
  await drag(page, r, [380, 400], [350, 400], 8);
  await expect.poll(() => gestures(page), { timeout: 15000 }).toBe(2);
  expect((await lastGesture(page)).settled).toBe('returned');
});
