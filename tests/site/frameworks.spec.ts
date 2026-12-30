import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

/** The hero book is live: until then the page is still loading the library and starting books. */
const settled = (page: import('@playwright/test').Page) => expect(page.locator('[data-hero-book]:not(.flat)')).toBeAttached({ timeout: 20000 });

test('the element is selected by default', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await expect(page.locator('[data-framework-switch] [data-framework="element"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-element');
});

test('choosing a framework changes the command and the sample everywhere', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await page.locator('[data-framework-switch] [data-framework="react"]').click();
  await expect(page.locator('[data-install-command]')).not.toHaveText('npm i le-pli-element');
  await expect(page.locator('[data-code-sample] pre')).toContainText('LePli');
  await expect(page.locator('[data-code-sample] [data-framework="react"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-framework-switch] [data-framework="element"]')).toHaveAttribute('aria-pressed', 'false');
});

test('the code tabs drive the switch under the book too', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await page.locator('[data-code-sample] [data-framework="svelte"]').click();
  await expect(page.locator('[data-framework-switch] [data-framework="svelte"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the choice survives a reload', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await page.locator('[data-framework="vue"]').first().click();
  await page.reload();
  await settled(page);
  await expect(page.locator('[data-framework="vue"]').first()).toHaveAttribute('aria-pressed', 'true');
});

test('an unknown stored framework falls back to the element', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('le-pli-framework', 'jquery'));
  await gotoHome(page);
  await settled(page);
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-element');
  await expect(page.locator('[data-framework-switch] [data-framework="element"]')).toHaveAttribute('aria-pressed', 'true');
});

test('a selected option is neutral, never a solid block', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  await settled(page);
  const bg = await page.locator('[data-framework="element"]').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(228, 217, 199)');
});
