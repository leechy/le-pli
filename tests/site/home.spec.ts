import { test, expect, type Page } from '@playwright/test';
import { gotoHome } from '../helpers/site';

const SLUGS = ['spread', 'single', 'covers', 'backgrounds', 'album', 'parser'];
const top = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.y;

test('six capability cards link to their examples', async ({ page }) => {
  await gotoHome(page);
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(SLUGS.map((s) => `/examples/${s}/`));
});

test('Russian cards link to the Russian examples', async ({ page }) => {
  await gotoHome(page, '/ru/');
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(SLUGS.map((s) => `/ru/examples/${s}/`));
});

for (const scheme of ['light', 'dark'] as const) {
  test(`exactly one filled accent button, Get started (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await gotoHome(page);
    const accent = scheme === 'light' ? 'rgb(168, 64, 31)' : 'rgb(236, 129, 99)';
    const filled = await page.locator('a, button').evaluateAll(
      (els, colour) => els.filter((el) => getComputedStyle(el).backgroundColor === colour).map((el) => el.textContent!.trim()),
      accent,
    );
    expect(filled).toEqual(['Get started']);
  });
}

test('the framework switch and Get started sit below the book, in that order', async ({ page }) => {
  await gotoHome(page);
  // Below the pages. (The book's own box is taller: it keeps room for a lifted sheet, under its neighbours.)
  const pagesBottom = await page.locator('[data-hero-book] le-pli').evaluate((el) => {
    const host = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return host.top + window.scrollY + (host.height + first.height) / 2;
  });
  expect(await top(page, '[data-framework-switch]')).toBeGreaterThan(pagesBottom);
  expect(await top(page, '.button-primary')).toBeGreaterThan(await top(page, '[data-framework-switch]'));
  expect(await top(page, '[data-capability]')).toBeGreaterThan(await top(page, '.button-primary'));
  expect(await top(page, '[data-code-sample]')).toBeGreaterThan(await top(page, '[data-capability]'));
  expect(await top(page, '[data-lab-teaser]')).toBeGreaterThan(await top(page, '[data-code-sample]'));
});

for (const width of [320, 390, 768, 1360]) {
  test(`no sideways scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/ru/']) {
      await gotoHome(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
    }
  });
}

test('the Russian home page has the same sections', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('[data-capability]')).toHaveCount(6);
  await expect(page.locator('[data-code-sample]')).toBeVisible();
  await expect(page.locator('[data-lab-teaser]')).toBeVisible();
});

test('nothing is set in Viaoda Libre below 32px', async ({ page }) => {
  await gotoHome(page);
  const small = await page.locator('main *, header *').evaluateAll((els) =>
    els.filter((el) => {
      const s = getComputedStyle(el);
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      return ownText && s.fontFamily.includes('Viaoda') && parseFloat(s.fontSize) < 32 && !el.closest('le-pli');
    }).map((el) => el.textContent!.trim().slice(0, 30)));
  expect(small).toEqual([]);
});

// ---- what the home page says, top to bottom ----

test('the headline is the motto, with one plain line under it saying what this is', async ({ page }) => {
  await gotoHome(page);
  await expect(page.locator('h1')).toHaveText('Great animation is invisible physics');
  await expect(page.locator('.hero .lead')).toHaveText('A small library for realistic page turns.');
  await expect(page.locator('.hero .eyebrow')).toHaveCount(0);
  await expect(page).toHaveTitle(/le-pli/);
});

test('the Russian home page says the same in Russian', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('h1')).toHaveText('Хорошая анимация — это невидимая физика');
  await expect(page.locator('.hero .lead')).toContainText('перелистывания страниц');
});

test('what the pages are is said under the book, above the framework switch', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  const about = page.locator('[data-about]');
  await expect(about).toContainText('Your pages stay ordinary HTML');
  const pagesBottom = await page.locator('[data-hero-book] le-pli').evaluate((el) => {
    const host = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return host.top + window.scrollY + (host.height + first.height) / 2;
  });
  const y = (await about.boundingBox())!.y + await page.evaluate(() => 0);
  expect(await top(page, '[data-about]')).toBeGreaterThan(pagesBottom);
  expect(await top(page, '[data-framework-switch]')).toBeGreaterThan(await top(page, '[data-about]'));
  expect(y).toBeGreaterThan(0);
});

test('the text in the book can be selected, as the page says it can', async ({ page }) => {
  await gotoHome(page);
  const book = page.locator('[data-hero-book] le-pli');
  await expect.poll(() => book.evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(2);
  expect(await book.evaluate((el: any) => el.interaction)).toBe('select');
  // On a page of text: selecting is allowed there.
  // WebKit answers under its prefixed name.
  const selectable = await page.locator('[data-hero-book] le-pli-page.story-page p').first().evaluate((el) => {
    const style = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
    return [style.userSelect, style.webkitUserSelect];
  });
  expect(selectable).toContain('text');
});
