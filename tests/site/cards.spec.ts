import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

const wide = { width: 1360, height: 900 };
// A card's book appears only after the library has loaded, which takes a while on a busy machine.
const slow = expect.configure({ timeout: 25000 });
test.setTimeout(90000);

test('with a mouse, a card on screen holds a live book', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await slow.poll(() => card.locator('le-pli').evaluate((el: any) => el.pageCount ?? 0).catch(() => 0)).toBeGreaterThan(1);
  await expect(card.locator('[data-card-book] svg')).toBeHidden();
});

test('books exist only for cards near the screen', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  await page.waitForTimeout(500);
  expect(await page.locator('[data-card-book] le-pli').count()).toBe(0); // the grid is below the first screen
  await page.locator('[data-capability]').first().scrollIntoViewIfNeeded();
  await slow.poll(() => page.locator('[data-card-book] le-pli').count()).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await slow.poll(() => page.locator('[data-card-book] le-pli').count()).toBe(0);
  await expect(page.locator('[data-card-book] svg').first()).toBeAttached();
});

test('with reduced motion the cards stay drawings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(wide);
  await gotoHome(page);
  await page.locator('[data-capability]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  expect(await page.locator('[data-card-book] le-pli').count()).toBe(0);
});

test('hovering a card turns its book', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  const b = card.locator('le-pli');
  await slow.poll(() => b.evaluate((el: any) => el.pageCount ?? 0).catch(() => 0)).toBeGreaterThan(1);
  const before = await b.evaluate((el: any) => el.page);
  await page.mouse.move(5, 5);
  await card.locator('h3').hover();
  await slow.poll(() => b.evaluate((el: any) => el.page), { timeout: 15000 }).not.toBe(before);
});

test('the card title is still a link to the example', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await slow.poll(() => card.locator('le-pli').count()).toBe(1);
  await card.locator('h3 a').click();
  await expect(page).toHaveURL(/\/examples\/spread\/$/);
});

test('the parser card keeps its drawing', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').nth(5);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  expect(await card.locator('le-pli').count()).toBe(0);
  await expect(card.locator('svg')).toBeVisible();
});

test('a card book never widens its card', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await slow.poll(() => card.locator('le-pli').count()).toBe(1);
  // Once the book has been fitted to its card.
  await slow.poll(async () => {
    const c = (await card.boundingBox())!, b = (await card.locator('le-pli').boundingBox())!;
    return b.x >= c.x && b.x + b.width <= c.x + c.width + 1;
  }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1360);
});

test('every live card book has a size and sits inside its card', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  await page.locator('[data-capability]').nth(3).scrollIntoViewIfNeeded();
  const books = page.locator('[data-card-book] le-pli');
  await slow.poll(() => books.count()).toBe(5);
  await slow.poll(async () => {
    const boxes = await books.evaluateAll((els) => els.map((el) => {
      const b = el.getBoundingClientRect(), c = el.closest('[data-card-book]')!.getBoundingClientRect();
      return b.width > 60 && b.height > 60 && b.left >= c.left - 1 && b.right <= c.right + 1 && b.top >= c.top - 1 && b.bottom <= c.bottom + 1;
    }));
    return boxes;
  }, { timeout: 10000 }).toEqual([true, true, true, true, true]);
});

for (const path of ['/', '/examples/']) {
  test(`live card books add no headings to ${path}, and no page errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize(wide);
    await gotoHome(page, path);
    await page.locator('[data-capability]').nth(3).scrollIntoViewIfNeeded();
    await slow.poll(() => page.locator('[data-card-book] le-pli').count()).toBe(5);
    await page.waitForTimeout(1500);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    expect(await page.locator('[data-card-book] .stage:not([aria-hidden="true"])').count()).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('a card book is placed the same way whatever the page direction', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await slow.poll(() => card.locator('le-pli').count()).toBe(1);
  const centred = async () => {
    const c = (await card.locator('[data-card-book]').boundingBox())!, b = (await card.locator('le-pli').boundingBox())!;
    return Math.abs((b.x + b.width / 2) - (c.x + c.width / 2)) < 2;
  };
  await slow.poll(centred).toBe(true);
  await page.evaluate(() => { document.documentElement.dir = 'rtl'; window.dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(500);
  expect(await centred()).toBe(true);
});

// ---- cards are links first: the book in them is not for the hand ----

test('clicking the book in a card opens the example', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await slow.poll(() => card.locator('le-pli').count()).toBe(1);
  const box = (await card.locator('[data-card-book]').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/examples\/spread\/$/);
});

test('dragging across the book in a card does not turn it', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').nth(2);
  await card.scrollIntoViewIfNeeded();
  const b = card.locator('le-pli');
  await slow.poll(() => b.evaluate((el: any) => el.pageCount ?? 0).catch(() => 0)).toBeGreaterThan(1);
  expect(await b.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
});

test('a card book turns by itself while the pointer is on the card, and stops when it leaves', async ({ page }) => {
  await page.setViewportSize(wide);
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  const b = card.locator('le-pli');
  await slow.poll(() => b.evaluate((el: any) => el.pageCount ?? 0).catch(() => 0)).toBeGreaterThan(1);
  const at = () => b.evaluate((el: any) => el.page as number);
  await page.mouse.move(5, 5);
  const start = await at();
  await card.locator('h3').hover();
  await slow.poll(at).not.toBe(start);
  const second = await at();
  await slow.poll(at).not.toBe(second); // it keeps going
  await page.mouse.move(5, 5);
  // A turn in flight, or the leafing back to the first page, may still land: wait until the book is at rest.
  await slow.poll(() => b.evaluate((el: any) => el.turning)).toBe(false);
  await page.waitForTimeout(600);
  await slow.poll(() => b.evaluate((el: any) => el.turning)).toBe(false);
  const rest = await at();
  await page.waitForTimeout(6000); // two of its intervals
  expect(await at()).toBe(rest);
  expect(await b.evaluate((el: any) => el.turning)).toBe(false);
});

// ---- touch screens: no pointer to hover with, so the card nearest the middle of the screen plays ----

async function phone(browser: import('@playwright/test').Browser, options: object = {}) {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, ...options });
  const page = await ctx.newPage();
  await gotoHome(page);
  // Some engines report a fine pointer even with touch emulated; then this is the mouse behaviour, tested above.
  test.skip(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches), 'no touch-only emulation here');
  return { ctx, page };
}
const centre = (page: import('@playwright/test').Page, n: number) =>
  page.locator('[data-capability]').nth(n).evaluate((el) => el.scrollIntoView({ block: 'center' }));
const liveCards = (page: import('@playwright/test').Page) =>
  page.locator('[data-capability]').evaluateAll((cards) => cards.map((c, i) => (c.querySelector('le-pli') ? i : -1)).filter((i) => i >= 0));

test('touch: only the card in the middle of the screen holds a book, and it turns by itself', async ({ browser }) => {
  const { ctx, page } = await phone(browser);
  await centre(page, 0);
  await slow.poll(() => liveCards(page)).toEqual([0]);
  const b = page.locator('[data-capability]').first().locator('le-pli');
  await slow.poll(() => b.evaluate((el: any) => el.pageCount ?? 0).catch(() => 0)).toBeGreaterThan(1);
  const start = await b.evaluate((el: any) => el.page);
  await slow.poll(() => b.evaluate((el: any) => el.page)).not.toBe(start);
  await ctx.close();
});

test('touch: scrolling another card to the middle moves the book there', async ({ browser }) => {
  const { ctx, page } = await phone(browser);
  await centre(page, 0);
  await slow.poll(() => liveCards(page)).toEqual([0]);
  await centre(page, 2);
  await slow.poll(() => liveCards(page)).toEqual([2]);
  await expect(page.locator('[data-capability]').first().locator('[data-card-book] svg')).toBeVisible();
  await ctx.close();
});

test('touch: no card book while the cards are off screen, or the middle card has none', async ({ browser }) => {
  const { ctx, page } = await phone(browser);
  await page.waitForTimeout(800);
  expect(await liveCards(page)).toEqual([]); // the grid is below the first screen
  await centre(page, 0);
  await slow.poll(() => liveCards(page)).toEqual([0]);
  await centre(page, 5); // the parser card is always a drawing
  await slow.poll(() => liveCards(page)).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  expect(await liveCards(page)).toEqual([]);
  await ctx.close();
});

test('touch: with reduced motion the cards stay drawings', async ({ browser }) => {
  const { ctx, page } = await phone(browser, { reducedMotion: 'reduce' });
  await centre(page, 0);
  await page.waitForTimeout(1200);
  expect(await liveCards(page)).toEqual([]);
  await ctx.close();
});

test('touch: a tap on the playing card still opens the example', async ({ browser }) => {
  const { ctx, page } = await phone(browser);
  await centre(page, 0);
  await slow.poll(() => liveCards(page)).toEqual([0]);
  // By position: the card's link lies over the book, which is the point.
  const box = (await page.locator('[data-capability]').first().locator('[data-card-book]').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/examples\/spread\/$/);
  await ctx.close();
});
