import { test, expect, type Page } from '@playwright/test';
import { gotoHome } from '../helpers/site';

const ground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const stored = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test('auto follows a dark system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await gotoHome(page);
  expect(await ground(page)).toBe('rgb(23, 19, 15)');
});

test('auto follows a light system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  expect(await ground(page)).toBe('rgb(242, 236, 225)');
});

test('a stored choice beats the system, with no flash', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('le-pli-theme', 'dark'));
  await gotoHome(page);
  expect(await stored(page)).toBe('dark');
  expect(await ground(page)).toBe('rgb(23, 19, 15)');
});

test('a garbage stored theme falls back to auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('le-pli-theme', 'purple'));
  await gotoHome(page);
  expect(await stored(page)).toBeUndefined();
  expect(await ground(page)).toBe('rgb(23, 19, 15)');
});

test('blocked storage does not break the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await gotoHome(page);
  await expect(page.locator('le-pli').first()).toBeVisible();
  expect(errors).toEqual([]);
});
