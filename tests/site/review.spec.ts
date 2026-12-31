// Cases found by the whole-branch review: each failed before its fix.
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gotoHome } from '../helpers/site';

const book = (page: Page) => page.locator('[data-hero-book] le-pli');
const pageOf = (page: Page) => book(page).evaluate((el: any) => el.page as number);
const ready = (page: Page) => expect.poll(() => book(page).evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(2);
const blockStorage = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
});

test('without WebGL2 the book is flat readable pages and offers no auto-turn', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as any).call(this, type, ...rest);
    } as any;
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await gotoHome(page);
  await page.waitForLoadState('networkidle');
  // The flat book is the whole story, as a column to read.
  const firstLeaf = page.locator('[data-hero-book] le-pli-page.story-page').first();
  await expect(firstLeaf).toBeVisible();
  expect((await firstLeaf.boundingBox())!.height).toBeGreaterThan(100);
  await expect(page.locator('[data-auto-turn]')).toBeHidden();
  await expect(page.locator('[data-install-command]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('if the library cannot load, it really did not, and an inside page shows', async ({ page }) => {
  await page.route('**/packages/le-pli*/**', (r) => r.abort());
  await gotoHome(page);
  await page.waitForLoadState('networkidle');
  expect(await page.evaluate(() => customElements.get('le-pli'))).toBeUndefined();
  await expect(page.locator('[data-hero-book] le-pli-page.story-page').first()).toBeVisible();
  await expect(page.locator('[data-hero-book] le-pli-page.story-page')).toContainText('Turn the page.');
  await expect(page.locator('[data-auto-turn]')).toBeHidden();
});

test('with storage blocked, a Russian browser can still choose English', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const page = await ctx.newPage();
  await blockStorage(page);
  await gotoHome(page, '/ru/');
  await page.locator('[data-language-switch]').click();
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.waitForTimeout(300);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await ctx.close();
});

test('in a Russian browser an explicit English choice sticks', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const page = await ctx.newPage();
  await gotoHome(page);
  await expect(page).toHaveURL(/\/ru\/$/);
  await page.locator('[data-language-switch]').click();
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await gotoHome(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await ctx.close();
});

test('with storage blocked, theme and framework still switch on the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await blockStorage(page);
  await gotoHome(page);
  await page.locator('[data-theme-switch]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.locator('[data-framework-switch] [data-framework="react"]').click();
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-react');
  expect(errors).toEqual([]);
});

test('letting go of the book starts the ten seconds again', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  const desk = page.locator('[data-hero-book] .desk');
  await desk.dispatchEvent('pointerdown');
  const held = await pageOf(page);
  await page.clock.runFor(9000);
  await desk.dispatchEvent('pointerup');
  // 17 s after the press, 8 s after letting go: still the visitor's.
  await page.clock.runFor(8000);
  expect(await pageOf(page)).toBe(held);
  await page.clock.runFor(12000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});

test('the auto-turn button is named for what it will do, with no pressed state', async ({ page }) => {
  await gotoHome(page);
  await ready(page);
  const button = page.locator('[data-auto-turn]');
  await expect(button).toHaveAttribute('aria-label', /pause/i);
  expect(await button.getAttribute('aria-pressed')).toBeNull();
  await button.click();
  await expect(button).toHaveAttribute('aria-label', /play/i);
  expect(await button.getAttribute('aria-pressed')).toBeNull();
});

test('the language list is a plain disclosure: links, Escape gives focus back', async ({ page }) => {
  await gotoHome(page);
  const button = page.locator('[data-language-switch]');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(await page.locator('[role="menu"], [role="menuitem"]').count()).toBe(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Русский' })).toBeVisible();
  await page.getByRole('link', { name: 'Русский' }).focus();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('both hosting targets are mapped in the repository, each to its own site', () => {
  const rc = JSON.parse(readFileSync('.firebaserc', 'utf8'));
  expect(rc.targets['le-pli-dev'].hosting).toEqual({ stand: ['le-pli-dev'], site: ['le-pli-site'] });
  const readme = readFileSync('README.md', 'utf8');
  expect(readme).toContain('https://stage.le-pli.dev');
  expect(readme).toContain('https://le-pli-site.web.app');
  expect(readme).not.toContain('target:apply');
});

test('no physical left or right in any site source, components included', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = `${dir}/${name}`;
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(astro|css)$/.test(name)) files.push(path);
    }
  };
  walk('site/src');
  expect(files.length).toBeGreaterThan(10);
  const bad = files.filter((f) => /\b(margin|padding|border|inset)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align:\s*(left|right)|float:\s*(left|right)/m.test(readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
  // A four-value padding or margin names a left and a right side too, unless both are the same.
  const lopsided = files.filter((f) => [...readFileSync(f, 'utf8').matchAll(/\b(?:padding|margin):[ \t]*([^\s;]+)[ \t]+([^\s;]+)[ \t]+([^\s;]+)[ \t]+([^\s;]+);/g)].some((m) => m[2] !== m[4]));
  expect(lopsided).toEqual([]);
});

test('320px with the longest install command: still no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoHome(page);
  await page.locator('[data-framework-switch] [data-framework="angular"]').click();
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-angular');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
