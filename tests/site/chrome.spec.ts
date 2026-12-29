import { test, expect } from '@playwright/test';
import { gotoHome, SITE } from '../helpers/site';

test('headings are Viaoda Libre, text is Mulish, both self-hosted', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await gotoHome(page);
  const font = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await font('h1')).toContain('Viaoda Libre');
  expect(await font('p')).toContain('Mulish');
  // load() resolves with the faces that cover the text: none would mean the file is missing.
  const faces = (font: string, text: string) => page.evaluate(([f, t]) => document.fonts.load(f, t).then((l) => l.length), [font, text]);
  expect(await faces('40px "Viaoda Libre"', 'Pages')).toBeGreaterThan(0);
  expect(await faces('40px "Viaoda Libre"', 'Страницы')).toBeGreaterThan(0);
  expect(await faces('16px "Mulish Variable"', 'Страницы')).toBeGreaterThan(0);
  expect(await faces('14px "JetBrains Mono"', 'npm')).toBeGreaterThan(0);
  expect([...hosts]).toEqual([new URL(SITE).host]);
});

test('the theme switch steps auto, light, dark and remembers', async ({ page }) => {
  await gotoHome(page);
  const sw = page.locator('[data-theme-switch]');
  await expect(sw).toHaveAttribute('aria-label', /system/i);
  await sw.click();
  await expect(sw).toHaveAttribute('aria-label', /light/i);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-label', /dark/i);
  await page.reload();
  await expect(page.locator('[data-theme-switch]')).toHaveAttribute('aria-label', /dark/i);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the theme switch is quiet and big enough to touch', async ({ page }) => {
  await gotoHome(page);
  const sw = page.locator('[data-theme-switch]');
  const box = (await sw.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  const s = await sw.evaluate((el) => {
    const c = getComputedStyle(el);
    return { border: c.borderTopWidth, bg: c.backgroundColor };
  });
  expect(s).toEqual({ border: '0px', bg: 'rgba(0, 0, 0, 0)' });
});

test('header links hide on a phone; the theme switch and GitHub stay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHome(page);
  await expect(page.locator('header nav a[data-nav]').first()).toBeHidden();
  await expect(page.locator('[data-theme-switch]')).toBeVisible();
  await expect(page.locator('header a[data-github]')).toBeVisible();
});
