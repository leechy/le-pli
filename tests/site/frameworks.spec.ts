import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

/** The hero book is live: until then the page is still loading the library and starting books. */
const settled = (page: import('@playwright/test').Page) => expect(page.locator('[data-hero-book]:not(.flat)')).toBeAttached({ timeout: 20000 });
const tab = (page: import('@playwright/test').Page, id: string) => page.locator(`[data-code-sample] [data-framework="${id}"]`);
const code = (page: import('@playwright/test').Page) => page.locator('[data-code-sample] pre');

test('one install command for every framework, and no switch beside it', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli');
  await expect(page.locator('[data-framework-switch]')).toHaveCount(0);
  await tab(page, 'react').click();
  await expect(code(page)).toContainText('le-pli/react');
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli');
});

test('under the book: what it works with, and what is still to come', async ({ page }) => {
  await gotoHome(page);
  const line = page.locator('[data-works-with]');
  for (const name of ['Web Components', 'React', 'Angular', 'Vue', 'Svelte', 'Solid']) await expect(line).toContainText(name);
  const soon = await line.locator('[data-soon]').evaluateAll((els) => els.map((e) => e.textContent!.replace(/\s+/g, ' ').trim()));
  // (nothing is still to come: all of them are there)
  expect(soon).toEqual([]);
});

test('the element is the sample shown first', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await expect(tab(page, 'element')).toHaveAttribute('aria-pressed', 'true');
  await expect(code(page)).toContainText(`import 'le-pli/define';`);
  await expect(code(page)).toContainText('<le-pli ');
});

test('React: the same package, its own entry and components', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await tab(page, 'react').click();
  await expect(tab(page, 'react')).toHaveAttribute('aria-pressed', 'true');
  await expect(tab(page, 'element')).toHaveAttribute('aria-pressed', 'false');
  await expect(code(page)).toContainText(`import { LePli, LePliPage } from 'le-pli/react';`);
  await expect(code(page)).toContainText('<LePli ');
});

test('Angular: the web component as it is', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await tab(page, 'angular').click();
  await expect(code(page)).toContainText(`import 'le-pli/define';`);
  await expect(code(page)).toContainText('CUSTOM_ELEMENTS_SCHEMA');
  await expect(code(page)).toContainText('<le-pli ');
});

test('Vue, Svelte and Solid: each its own entry of the same package, in its own manner', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  const own: Record<string, string[]> = {
    vue: [`import { LePli, LePliPage } from 'le-pli/vue';`, '<template>', 'cover-title="My book"'],
    svelte: [`import { LePli, LePliPage } from 'le-pli/svelte';`, '<LePli ', 'coverTitle="My book"'],
    solid: [`import { LePli, LePliPage } from 'le-pli/solid';`, '<LePli ', 'coverTitle="My book"'],
  };
  for (const [id, texts] of Object.entries(own)) {
    await expect(tab(page, id)).toBeEnabled();
    await tab(page, id).click();
    await expect(tab(page, id)).toHaveAttribute('aria-pressed', 'true');
    for (const text of texts) await expect(code(page)).toContainText(text);
  }
  await expect(page.locator('[data-code-sample] [data-framework]:disabled')).toHaveCount(0);
});

test('the choice survives a reload', async ({ page }) => {
  await gotoHome(page);
  await settled(page);
  await tab(page, 'react').click();
  await page.reload();
  await settled(page);
  await expect(tab(page, 'react')).toHaveAttribute('aria-pressed', 'true');
  await expect(code(page)).toContainText('le-pli/react');
});

// (a name that was never a framework here, and one that is no longer spelt so)
for (const stored of ['jquery', 'vue2']) {
  test(`a stored choice of "${stored}" falls back to the element`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('le-pli-framework', value), stored);
    await gotoHome(page);
    await settled(page);
    await expect(tab(page, 'element')).toHaveAttribute('aria-pressed', 'true');
    await expect(code(page)).toContainText(`import 'le-pli/define';`);
  });
}

test('a selected option is neutral, never a solid block', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  const bg = await tab(page, 'element').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(228, 217, 199)');
});
