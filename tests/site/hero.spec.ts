import { test, expect, type Page } from '@playwright/test';
import { gotoHome } from '../helpers/site';

const book = (page: Page) => page.locator('[data-hero-book] le-pli');
const pageOf = (page: Page) => book(page).evaluate((el: any) => el.page as number);
/** The book is live: the element is upgraded and has read its pages. */
const ready = (page: Page) => expect.poll(() => book(page).evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(2);

test('the hero book has twelve pages between hard covers', async ({ page }) => {
  await gotoHome(page);
  await ready(page);
  expect(await book(page).evaluate((el: any) => el.pageCount)).toBe(12);
  const papers = await page.locator('[data-hero-book] le-pli-page').evaluateAll((els) => els.map((e) => e.getAttribute('paper')));
  expect(papers[0]).toBe('hard');
  expect(papers[11]).toBe('hard');
});

test('the book turns by itself', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  const before = await pageOf(page);
  await page.clock.runFor(9000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(before);
});

test('touching the book stops it, and it resumes after ten seconds', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  // On the desk around the book, where a press on the book bubbles to: a press on a page itself would also start a drag.
  await page.locator('[data-hero-book] .desk').dispatchEvent('pointerdown');
  const held = await pageOf(page);
  await page.clock.runFor(8000);
  expect(await pageOf(page)).toBe(held);
  await page.clock.runFor(12000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});

test('pause stays paused', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  await page.locator('[data-auto-turn]').click();
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
  const held = await pageOf(page);
  await page.clock.runFor(30000);
  expect(await pageOf(page)).toBe(held);
});

test('with reduced motion the book waits for Play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
  const held = await pageOf(page);
  await page.clock.runFor(20000);
  expect(await pageOf(page)).toBe(held);
  await page.locator('[data-auto-turn]').click();
  await page.clock.runFor(9000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});

test('if the library cannot start, the pages are still readable', async ({ page }) => {
  // Only the library's own modules; the checkout folder is also called le-pli, so match on packages/.
  await page.route('**/packages/le-pli*/**', (r) => r.abort());
  await gotoHome(page);
  await expect(page.locator('[data-hero-book] le-pli-page').nth(1)).toBeVisible();
  await expect(page.locator('[data-hero-book]')).toContainText('le-pli');
  await expect(page.locator('[data-install-command]')).toBeVisible();
});

test('on a phone the book is one page, leaves gutters and room to scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHome(page);
  await ready(page);
  await expect.poll(() => book(page).evaluate((el: any) => el.display)).toBe('single');
  const box = (await book(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(20);
  expect(390 - (box.x + box.width)).toBeGreaterThanOrEqual(20);
  expect(box.height).toBeLessThanOrEqual((844 * 2) / 3);
});

test('on a wide screen the book is a spread', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  await expect.poll(() => book(page).evaluate((el: any) => el.display)).toBe('spread');
});
