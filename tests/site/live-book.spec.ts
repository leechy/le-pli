import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

test('one library import serves every book on the page', async ({ page }) => {
  const defines: string[] = [];
  page.on('request', (r) => { if (/le-pli-element\/src\/define/.test(r.url())) defines.push(r.url()); });
  await gotoHome(page);
  await expect.poll(() => page.locator('.book-frame:not(.flat)').count()).toBeGreaterThan(0);
  expect(defines.length).toBe(1);
});

test('the hero is a book-frame and goes live', async ({ page }) => {
  await gotoHome(page);
  await expect(page.locator('[data-hero-book].book-frame')).toHaveCount(1);
  await expect(page.locator('[data-hero-book].book-frame.flat')).toHaveCount(0);
});
