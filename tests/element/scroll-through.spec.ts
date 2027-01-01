import { test, expect, type Page } from '@playwright/test';

// Real touches (through the browser's own input): only they scroll, and only Chromium can be given them.
const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 420, height: 700 }, hasTouch: true, isMobile: true });
test.skip(({ browserName }) => browserName !== 'chromium', 'real touches need the DevTools protocol');

async function open(page: Page, on: boolean) {
  await page.goto(`${STAND}/element-test.html?single`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await page.evaluate(on => { document.body.style.height = '3000px'; const el = window.elTest.el; el.style.width = '400px'; el.toggleAttribute('scroll-through', on); }, on); await page.waitForTimeout(400);
}
async function swipe(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const cdp = await page.context().newCDPSession(page), send = (type: string, x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await send('touchStart', x0, y0); for (let i = 1; i <= 20; i++) { await send('touchMove', x0 + ((x1 - x0) * i) / 20, y0 + ((y1 - y0) * i) / 20); await page.waitForTimeout(12); } await send('touchEnd'); await page.waitForTimeout(300);
  await expect.poll(() => page.evaluate(() => window.elTest.el.turning), { timeout: 8000 }).toBe(false);
}
const now = (page: Page) => page.evaluate(() => ({ scrolled: scrollY > 50, page: window.elTest.el.page, told: window.elTest.log.length }));

test('with scroll-through a finger going up scrolls the site and does not touch the book', async ({ page }) => {
  await open(page, true); await swipe(page, 200, 400, 205, 150); expect(await now(page)).toEqual({ scrolled: true, page: 0, told: 0 });
});

test('with scroll-through a finger going across turns the page and does not scroll', async ({ page }) => {
  await open(page, true); await swipe(page, 370, 300, 30, 250); expect(await now(page)).toEqual({ scrolled: false, page: 1, told: 3 });
});

test('without it any finger is the book\'s, as ever', async ({ page }) => {
  await open(page, false); await swipe(page, 370, 400, 372, 150); const r = await now(page); expect(r.scrolled).toBe(false); expect(r.told).toBeGreaterThan(0);
  await swipe(page, 370, 300, 30, 250); expect((await now(page)).page).toBe(1);
});

test('a site scrolled past the book does not stop its turning by itself; a finger across does', async ({ page }) => {
  await open(page, true); await page.evaluate(() => { const w = window as unknown as { elTest: { el: unknown; createAutoplay(b: unknown, o: object): { running: boolean } }; auto: { running: boolean } }; w.auto = w.elTest.createAutoplay(w.elTest.el, { interval: 60000 }); });
  const running = () => page.evaluate(() => (window as unknown as { auto: { running: boolean } }).auto.running);
  await swipe(page, 200, 400, 205, 300); expect(await running()).toBe(true); await page.evaluate(() => scrollTo(0, 0)); await swipe(page, 370, 300, 30, 280); expect(await running()).toBe(false);
});

test('the attribute and the property say the same, and taking the attribute away turns it off', async ({ page }) => {
  await open(page, false);
  const state = () => page.evaluate(() => [window.elTest.el.scrollThrough, getComputedStyle(window.elTest.el).touchAction]);
  expect(await state()).toEqual([false, 'none']);
  await page.evaluate(() => window.elTest.el.setAttribute('scroll-through', '')); expect(await state()).toEqual([true, 'pan-y']);
  await page.evaluate(() => { window.elTest.el.interaction = 'read'; }); expect(await state()).toEqual([true, 'pan-y']); // whatever the mode
  await page.evaluate(() => window.elTest.el.removeAttribute('scroll-through')); expect(await state()).toEqual([false, 'none']);
  await page.evaluate(() => { window.elTest.el.scrollThrough = true; }); expect(await state()).toEqual([true, 'pan-y']);
});
