import type { Page } from '@playwright/test';

/** The site's dev server (see playwright.config.ts). */
export const SITE = process.env.LE_PLI_SITE ?? 'http://127.0.0.1:5191';

export async function gotoHome(page: Page, path = '/'): Promise<void> {
  await page.goto(SITE + path);
}
