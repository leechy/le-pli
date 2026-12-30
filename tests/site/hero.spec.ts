import { test, expect, type Page } from '@playwright/test';
import { gotoHome } from '../helpers/site';

const book = (page: Page) => page.locator('[data-hero-book] le-pli');
const pageOf = (page: Page) => book(page).evaluate((el: any) => el.page as number);
/** The book is live: the element is upgraded and has read its pages. */
const ready = (page: Page) => expect.poll(() => book(page).evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(2);

test('the hero book is ten pages in the library\'s own hard cover, with page numbers', async ({ page }) => {
  await gotoHome(page);
  await ready(page);
  // Ten pages of ours; the cover and its endpapers are pages the library adds, two at each end.
  expect(await page.locator('[data-hero-book] le-pli-page.leaf').count()).toBe(10);
  expect(await book(page).evaluate((el: any) => el.pageCount)).toBe(14);
  await expect(page.locator('[data-hero-book] .le-pli-cover-front')).toContainText('le-pli');
  expect(await book(page).evaluate((el) => el.hasAttribute('page-numbers') && el.hasAttribute('scroll-through'))).toBe(true);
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
  await page.locator('[data-hero-book] .desk').dispatchEvent('pointerup');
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
  // The page itself, without the room the book keeps around it for a lifted sheet.
  const box = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect();
    const [block, inline] = getComputedStyle(el).getPropertyValue('--le-pli-room').trim().split(/\s+/).map(parseFloat);
    return { x: host.x + inline, width: host.width - 2 * inline, height: host.height - 2 * block };
  });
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

test('the hero book has room around its pages for a lifted sheet', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const room = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return { block: (host.height - first.height) / 2, inline: (host.width - 2 * first.width) / 2, page: first.width };
  });
  expect(room.block).toBeGreaterThanOrEqual(120);
  expect(room.inline).toBeGreaterThanOrEqual(160);
  expect(room.page).toBeGreaterThanOrEqual(380); // and the pages did not shrink to pay for it
});

test('the room around the hero book does not push the page apart', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const gaps = await page.evaluate(() => {
    const b = document.querySelector('[data-hero-book] le-pli')!, host = b.getBoundingClientRect();
    const first = b.querySelector('le-pli-page')!.getBoundingClientRect();
    const pagesTop = host.top + (host.height - first.height) / 2, pagesBottom = pagesTop + first.height;
    return {
      above: pagesTop - document.querySelector('.lead')!.getBoundingClientRect().bottom,
      below: document.querySelector('[data-auto-turn]')!.getBoundingClientRect().top - pagesBottom,
    };
  });
  expect(gaps.above).toBeGreaterThan(10);
  expect(gaps.above).toBeLessThan(70);
  expect(gaps.below).toBeGreaterThan(10);
  expect(gaps.below).toBeLessThan(70);
});

test('what sits around the book stays on top of its room and can be used', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const tops = await page.evaluate(() => ['[data-auto-turn]', '[data-framework="react"]', '.lead'].map((sel) => {
    const el = document.querySelector(sel)!;
    el.scrollIntoView({ block: 'center' }); // elementFromPoint sees only what is on screen
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el)) && hit.localName !== 'le-pli';
  }));
  expect(tops).toEqual([true, true, true]);
});
