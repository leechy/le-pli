import { test, expect, type Page } from '@playwright/test';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
interface ViewTest { book: { page: number; turning: boolean }; view: { dispose(): void }; pixel(x: number, y: number): string; spine: { x: number; y: number }; page: { width: number; height: number } }
declare global { interface Window { viewTest: ViewTest } }

async function open(page: Page) {
  await page.goto(`${STAND}/view-test.html`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => ({ spine: window.viewTest.spine, size: window.viewTest.page }));
}
/** Near a colour: the flat sheet is drawn texel for texel, the lifted one is shaded, so allow some slack. */
const near = (hex: string, want: string): boolean => [1, 3, 5].every(i => Math.abs(parseInt(hex.slice(i, i + 2), 16) - parseInt(want.slice(i, i + 2), 16)) < 40);

test('it draws the open spread', async ({ page }) => {
  const { spine, size } = await open(page);
  expect(await page.evaluate(([x, y]) => window.viewTest.pixel(x, y), [spine.x + size.width / 2, spine.y + size.height / 2])).toBe('#ff0000');
  expect(await page.evaluate(([x, y]) => window.viewTest.pixel(x, y), [spine.x - size.width / 2, spine.y + size.height / 2])).toBe('none');
});

test('a drag turns the page', async ({ page }) => {
  const { spine, size } = await open(page);
  const y = spine.y + size.height * 0.6;
  await page.mouse.move(spine.x + size.width * 0.9, y); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(spine.x + size.width * (0.9 - 1.6 * i / 30), y); }
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.viewTest.book.turning), { timeout: 8000 }).toBe(false);
  expect(await page.evaluate(() => window.viewTest.book.page)).toBe(1);
  const left = await page.evaluate(([x, y]) => window.viewTest.pixel(x, y), [spine.x - size.width / 2, spine.y + size.height / 2]);
  const right = await page.evaluate(([x, y]) => window.viewTest.pixel(x, y), [spine.x + size.width / 2, spine.y + size.height / 2]);
  expect(near(left, '#00ff00'), left).toBe(true);
  expect(right).toBe('#0000ff');
});

test('dispose twice is harmless', async ({ page }) => {
  await open(page);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => { window.viewTest.view.dispose(); window.viewTest.view.dispose(); });
  expect(errors).toEqual([]);
});
