import { test, expect, type Page } from '@playwright/test';
import { SITE } from '../helpers/site';

export const open = (page: Page, slug: string, prefix = '') => page.goto(`${SITE}${prefix}/examples/${slug}/`);
export const book = (page: Page) => page.locator('[data-example-book] le-pli');
const count = (page: Page) => book(page).evaluate((el: any) => el.pageCount ?? 0);
const noWebGL2 = (page: Page) => page.addInitScript(() => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return type === 'webgl2' ? null : (real as any).call(this, type, ...rest);
  } as any;
});

test('the spread example is a live book of eight pages', async ({ page }) => {
  await open(page, 'spread');
  await expect.poll(() => count(page)).toBe(8);
  expect(await book(page).evaluate((el: any) => el.display)).toBe('spread');
});

test('the source panel shows exactly what runs', async ({ page }) => {
  await open(page, 'spread');
  await expect.poll(() => count(page)).toBe(8);
  const shown = await page.locator('[data-source] pre').innerText();
  expect(shown).toContain(`import 'le-pli-element/define';`);
  expect(shown).toContain('<le-pli display="spread" paper="book" page="1" scroll-through>');
  expect(shown).toContain('<style>');
  // Every page of the running book appears in the shown source, in order.
  const running = await book(page).evaluate((el) => [...el.children].map((c) => c.querySelector('h2, h1, p')!.textContent!.trim().slice(0, 30)));
  expect(running.length).toBe(8);
  let at = 0;
  for (const text of running) {
    at = shown.indexOf(text, at);
    expect(at, text).toBeGreaterThan(-1);
  }
});

test('copy puts the source on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only in Playwright');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, 'spread');
  await page.locator('[data-copy]').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<le-pli display="spread"');
  await expect(page.locator('[data-copy]')).toHaveText('Copied');
});

test('without WebGL2 every page of the example is readable', async ({ page }) => {
  await noWebGL2(page);
  await open(page, 'spread');
  await page.waitForLoadState('networkidle');
  const pages = page.locator('[data-example-book] le-pli-page');
  await expect(pages).toHaveCount(8);
  for (let i = 0; i < 8; i++) await expect(pages.nth(i)).toBeVisible();
  expect((await pages.nth(7).boundingBox())!.height).toBeGreaterThan(100);
  await expect(page.locator('[data-source] pre')).toBeVisible();
});

test('the Russian page has Russian words around an unchanged book', async ({ page, context }) => {
  await open(page, 'spread', '/ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toContainText('Разворот');
  const other = await context.newPage();
  await open(other, 'spread');
  expect(await page.locator('[data-source] pre').innerText()).toBe(await other.locator('[data-source] pre').innerText());
});

test('an unknown example is a 404 page with a way back', async ({ page }) => {
  const res = await page.goto(`${SITE}/examples/nope/`);
  expect(res!.status()).toBe(404);
  await expect(page.locator('main').getByRole('link', { name: /examples/i })).toBeVisible();
});

const SLUGS = ['spread', 'single', 'covers', 'backgrounds', 'album', 'parser'];

test('the gallery lists the six examples in order', async ({ page }) => {
  await page.goto(`${SITE}/examples/`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Examples');
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(SLUGS.map((s) => `/examples/${s}/`));
});

test('the Russian gallery links to Russian examples', async ({ page }) => {
  await page.goto(`${SITE}/ru/examples/`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(SLUGS.map((s) => `/ru/examples/${s}/`));
});

test('Examples is marked current in the header on gallery and example pages', async ({ page }) => {
  for (const path of ['/examples/', '/examples/spread/']) {
    await page.goto(SITE + path);
    await expect(page.locator('header a[data-nav][aria-current="page"]')).toHaveText('Examples');
  }
});

test('previous and next walk the examples', async ({ page }) => {
  await open(page, 'spread');
  await expect(page.locator('a[data-prev]')).toHaveCount(0);
  await expect(page.locator('a[data-next]')).toHaveAttribute('href', '/examples/single/');
  await open(page, 'single');
  await expect(page.locator('a[data-prev]')).toHaveAttribute('href', '/examples/spread/');
});

test('the single example shows one page at a time', async ({ page }) => {
  await open(page, 'single');
  await expect.poll(() => count(page)).toBe(6);
  expect(await book(page).evaluate((el: any) => el.display)).toBe('single');
  expect(await page.locator('[data-source] pre').innerText()).toContain('display="single"');
});

test('the covers example gets its cover and endpapers from attributes, and says so in its source', async ({ page }) => {
  await open(page, 'covers');
  // Six pages of ours; the library binds them in a cover with endpapers, two pages at each end.
  await expect.poll(() => count(page)).toBe(10);
  expect(await page.locator('[data-example-book] le-pli-page.inside').count()).toBe(6);
  await expect(page.locator('[data-example-book] .le-pli-cover-front')).toContainText('Covers');
  await expect(page.locator('[data-example-book] .le-pli-cover-front')).toContainText('a short book about boards');
  expect(await page.locator('[data-example-book] .le-pli-endpaper.endpaper, [data-example-book] .le-pli-endpaper .endpaper, [data-example-book] .endpaper').count()).toBeGreaterThan(0);
  const shown = await page.locator('[data-source] pre').innerText();
  expect(shown).toContain('cover-title="Covers"');
  expect(shown).toContain('endpaper="endpaper"');
  expect(shown).not.toContain('paper="hard"');
});

test('every example lets a vertical swipe scroll the page, and shows the bare attribute', async ({ page }) => {
  for (const slug of SLUGS) {
    await open(page, slug);
    expect(await book(page).evaluate((el) => el.hasAttribute('scroll-through')), slug).toBe(true);
    const shown = await page.locator('[data-source] pre').innerText();
    if (slug !== 'parser') expect(shown, slug).toMatch(/<le-pli [^>]*\bscroll-through>/);
  }
});

for (const slug of ['spread', 'single', 'covers']) {
  test(`next() turns a page in the ${slug} example`, async ({ page }) => {
    await open(page, slug);
    await expect.poll(() => count(page)).toBeGreaterThan(1);
    const before = await book(page).evaluate((el: any) => el.page);
    await expect.poll(() => book(page).evaluate((el: any) => el.next())).toBe(true);
    await expect.poll(() => book(page).evaluate((el: any) => el.page), { timeout: 15000 }).toBeGreaterThan(before);
  });
}

test('backgrounds: pages carry their own grounds, and one is a picture', async ({ page }) => {
  await open(page, 'backgrounds');
  await expect.poll(() => count(page)).toBe(8);
  const grounds = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) =>
    els.map((el) => { const s = getComputedStyle(el); return s.backgroundImage + '|' + s.backgroundColor; }));
  expect(new Set(grounds).size).toBeGreaterThanOrEqual(5);
  expect(grounds.some((g) => g.includes('/examples/album/'))).toBe(true);
});

test('album: every picture loads from this site and has alt text', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/examples/album/') && !r.ok()) failed.push(r.url()); });
  await open(page, 'album');
  await expect.poll(() => count(page)).toBe(8);
  const imgs = page.locator('[data-example-book] img');
  expect(await imgs.count()).toBeGreaterThanOrEqual(6);
  for (const alt of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('alt')))) expect(alt!.length).toBeGreaterThan(3);
  await expect.poll(() => imgs.evaluateAll((els) => els.every((e) => (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
  expect(new Set(await imgs.evaluateAll((els) => els.map((e) => new URL((e as HTMLImageElement).src).origin)))).toEqual(new Set([SITE]));
  expect(failed).toEqual([]);
});

test('album: the last pages are ordinary markup, a list and a table', async ({ page }) => {
  await open(page, 'album');
  await expect.poll(() => count(page)).toBe(8);
  const pages = page.locator('[data-example-book] le-pli-page');
  expect(await pages.nth(6).locator('dl dt').count()).toBeGreaterThan(2);
  expect(await pages.nth(7).locator('table tr').count()).toBeGreaterThan(2);
});

test('album pages are wider than tall', async ({ page }) => {
  await open(page, 'album');
  await expect.poll(() => count(page)).toBe(8);
  expect(await book(page).evaluate((el: any) => el.aspect)).toBeCloseTo(4 / 3, 2);
});

test('the album SVGs carry no script, no text and no embedded images', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = 'site/public/examples/album/';
  const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));
  expect(files.length).toBe(6);
  for (const f of files) expect(readFileSync(dir + f, 'utf8'), f).not.toMatch(/<script|<text|<image|<foreignObject|href=|on\w+=/i);
});

test('no example pads its pages in percentages', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = 'site/src/examples/';
  for (const slug of readdirSync(dir)) {
    const css = readFileSync(`${dir}${slug}/book.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css, slug).not.toMatch(/padding[^;]*%/);
  }
  expect(readdirSync(dir).length).toBe(6);
});

test('previous and next are cards with the example\'s picture and name', async ({ page }) => {
  await open(page, 'single');
  for (const [sel, name] of [['a[data-prev]', 'Full spread'], ['a[data-next]', 'Covers and endpapers']] as const) {
    const link = page.locator(sel);
    await expect(link).toContainText(name);
    await expect(link.locator('svg')).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThan(100);
  }
  await page.locator('a[data-next]').click();
  await expect(page).toHaveURL(/\/examples\/covers\/$/);
});

test('an example book has room around its pages for a lifted sheet', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, 'spread');
  await expect.poll(() => count(page)).toBe(8);
  const room = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return { block: (host.height - first.height) / 2, inline: (host.width - 2 * first.width) / 2 };
  });
  expect(room.block).toBeGreaterThanOrEqual(120);
  expect(room.inline).toBeGreaterThanOrEqual(160);
});

test('no page of a book is sized in viewport units', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const slug of readdirSync('site/src/examples/')) {
    expect(strip(readFileSync(`site/src/examples/${slug}/book.css`, 'utf8')), slug).not.toMatch(/\d(vw|vh|vmin|vmax)\b/);
  }
  // The hero's pages: every rule for .leaf or .cover.
  const hero = strip(readFileSync('site/src/components/HeroBook.astro', 'utf8'));
  const rules = [...hero.matchAll(/\.(?:leaf|cover)[^{]*\{[^}]*\}/g)].map((m) => m[0]);
  expect(rules.length).toBeGreaterThan(3);
  for (const rule of rules) expect(rule).not.toMatch(/\d(vw|vh|vmin|vmax)\b/);
});
