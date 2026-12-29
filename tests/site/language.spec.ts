import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { gotoHome } from '../helpers/site';

test('the Russian home page is Russian', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('header')).toContainText('Примеры');
});

test('the switch goes to the same page in the other language and remembers', async ({ page }) => {
  await gotoHome(page);
  await page.locator('[data-language-switch]').click();
  await page.getByRole('menuitem', { name: 'Русский' }).click();
  await expect(page).toHaveURL(/\/ru\/$/);
  await gotoHome(page);
  await expect(page).toHaveURL(/\/ru\/$/);
});

test('choosing English on a Russian page goes back and stays', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await page.locator('[data-language-switch]').click();
  await page.getByRole('menuitem', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await gotoHome(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a first visit follows the browser language', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const page = await ctx.newPage();
  await gotoHome(page);
  await expect(page).toHaveURL(/\/ru\/$/);
  await ctx.close();
});

test('the page direction comes from the locale table', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('site CSS uses no physical left or right', () => {
  const dir = 'site/src/styles/';
  const css = readdirSync(dir).map((f) => readFileSync(dir + f, 'utf8')).join('\n');
  expect(css).not.toMatch(/\b(margin|padding|border|inset)-(left|right)\b|\b(left|right)\s*:|text-align:\s*(left|right)/);
});

test('a garbage stored language stays on English', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('le-pli-lang', 'xx'));
  await gotoHome(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test.fixme('install commands are not translated', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('[data-install-command]')).toContainText('npm i');
});
