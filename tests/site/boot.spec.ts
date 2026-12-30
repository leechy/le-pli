import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

test('the home page holds an upgraded <le-pli> with pages', async ({ page }) => {
  await gotoHome(page);
  const book = page.locator('le-pli').first();
  await expect(book).toBeVisible();
  await expect.poll(() => book.evaluate((el: any) => el.pageCount)).toBeGreaterThan(1);
});
