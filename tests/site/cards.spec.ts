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

test('on a touch screen the cards stay drawings', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await gotoHome(page);
  await page.locator('[data-capability]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  expect(await page.locator('[data-card-book] le-pli').count()).toBe(0);
  await expect(page.locator('[data-card-book] svg').first()).toBeVisible();
  await ctx.close();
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
  await page.waitForTimeout(3500); // a turn in flight may still land
  const rest = await at();
  await page.waitForTimeout(4000);
  expect(await at()).toBe(rest);
});
