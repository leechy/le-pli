import { test, expect, type Page } from '@playwright/test';
import { SITE } from '../helpers/site';

const open = (page: Page, prefix = '') => page.goto(`${SITE}${prefix}/reference/`);
const article = (page: Page) => page.locator('[data-reference]');
/** The names that begin the entries of the section under a heading. */
const entries = (page: Page, id: string) => page.evaluate((id) => {
  const out: string[] = [];
  for (let el = document.getElementById(id)?.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) {
    for (const li of el.querySelectorAll(':scope > li')) { const code = li.querySelector(':scope > code:first-child, :scope > p > code:first-child'); if (code) out.push(code.textContent!); }
  }
  return out;
}, id);

test('the reference names every attribute the element observes, and no other', async ({ page }) => {
  await open(page);
  await expect(page.locator('h1')).toHaveCount(1);
  await page.evaluate((path) => import(path).then((m) => m.loadLibrary()), '/src/lib/live-book.ts');
  const observed = await page.evaluate(() => [...(customElements.get('le-pli') as any).observedAttributes as string[]].sort());
  expect((await entries(page, 'attributes')).sort()).toEqual(observed);
});

test('what the reference says of methods and properties is there on the element', async ({ page }) => {
  await open(page);
  await page.evaluate((path) => import(path).then((m) => m.loadLibrary()), '/src/lib/live-book.ts');
  const named = (await entries(page, 'methods-and-properties')).map((n) => n.replace(/\(.*$/, ''));
  expect(named.length).toBeGreaterThan(4);
  const missing = await page.evaluate((names) => { const proto = customElements.get('le-pli')!.prototype; return names.filter((n) => !(n in proto)); }, named);
  expect(missing).toEqual([]);
});

test('the reference covers the events, the page element and the other entries', async ({ page }) => {
  await open(page);
  expect(await entries(page, 'events')).toEqual(['pagechange', 'turnstart', 'turnend']);
  expect(await entries(page, 'le-pli-page')).toEqual(['paper', 'cover', 'pasted']);
  for (const text of ['le-pli/autoplay', 'createAutoplay', 'le-pli/boot', 'bootScript', 'le-pli/react', 'onPageChange', 'le-pli/vue', 'v-model:page', 'le-pli/svelte', 'bind:element', 'le-pli/solid', 'le-pli-foliate', 'openBook(', 'onrelocate', ':state(current)', '--le-pli-room']) await expect(article(page)).toContainText(text);
});

test('the list of sections leads to each of them', async ({ page }) => {
  await open(page);
  const links = await page.locator('[data-reference-nav] a').evaluateAll((els) => els.map((a) => a.getAttribute('href')!));
  expect(links.length).toBeGreaterThan(5);
  const broken = await page.evaluate((links) => links.filter((l) => !document.getElementById(decodeURIComponent(l.slice(1)))), links);
  expect(broken).toEqual([]);
  await expect(page.locator('header a[data-nav][aria-current="page"]')).toHaveText('Reference');
});

test('the reference in Russian names the same things', async ({ page }) => {
  await open(page);
  const code = () => article(page).locator('li > code:first-child').evaluateAll((els) => els.map((e) => e.textContent));
  const en = await code();
  await open(page, '/ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toContainText(/[а-я]/i);
  expect(await code()).toEqual(en);
});

test('the reference on a phone: nothing wider than the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
