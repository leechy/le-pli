import { test, expect, type Page } from '@playwright/test';

const STAND = 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1200, height: 800 } });
type El = HTMLElement & { page: number; display: string; turning: boolean; pageCount: number };

async function open(page: Page) {
  await page.goto(`${STAND}/book.html`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => {
    const el = document.querySelector('le-pli')!, r = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return { top: r.top, mid: r.left + r.width / 2, page: { width: first.width, height: first.height }, height: r.height };
  });
}

test('the cover turns as a board and the pages as paper', async ({ page }) => {
  const b = await open(page);
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).pageCount)).toBe(16);
  const changes: unknown[] = [];
  await page.exposeFunction('changed', (d: unknown) => changes.push(d));
  await page.evaluate(() => document.querySelector('le-pli')!.addEventListener('pagechange', e => (window as unknown as { changed(d: unknown): void }).changed((e as CustomEvent).detail)));
  const y = b.top + b.height / 2;
  for (let n = 0; n < 2; n++) {
    await page.mouse.move(b.mid + b.page.width * 0.9, y); await page.mouse.down();
    for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(b.mid + b.page.width * (0.9 - 1.6 * i / 30), y); }
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => (document.querySelector('le-pli') as El).turning), { timeout: 8000 }).toBe(false);
  }
  expect(changes).toEqual([{ page: 1, previous: 0, reason: 'turn' }, { page: 3, previous: 1, reason: 'turn' }]);
  await expect(page.locator('[data-ui=status]')).toHaveText('стр. 2–3 из 12');
});

test('display single from the switch', async ({ page }) => {
  await open(page);
  await page.locator('[data-ui=display]').selectOption('single');
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).display)).toBe('single');
  await expect(page.locator('[data-ui=status]')).toHaveText('обложка');
});
