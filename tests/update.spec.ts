import { test, expect, type Page } from '@playwright/test';
import { diffRatio, foLimit, fromDataUrl, openHarness } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1700 } });

const updates = (page: Page) => page.evaluate(() => window.harness.updates);

for (const mode of ['outside', 'slot'] as const) {
  test.describe(`page ${mode}`, () => {
    test.beforeEach(async ({ page, browserName }) => {
      test.skip(mode === 'slot' && browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
      await openHarness(page);
      await page.evaluate(m => window.harness.capture({ mode: m }), mode);
    });

    test('text change updates the texture', async ({ page, browserName }) => {
      await page.evaluate(() => { for (const h of [window.harness.el!.querySelector('h1')!, document.querySelector('#ref h1')!]) h.textContent = 'Глава четвёртая'; });
      await expect.poll(() => updates(page)).toBeGreaterThan(0);
      const ref = await page.locator(mode === 'outside' ? '#stage .page' : '#ref > .page').screenshot();
      const png = fromDataUrl((await page.evaluate(() => window.harness.snapshot())).png!);
      expect(diffRatio(png, ref)).toBeLessThanOrEqual(mode === 'slot' ? 0 : foLimit(browserName));
    });

    test('a burst of changes is coalesced', async ({ page }) => {
      await page.evaluate(() => { const h = window.harness.el!.querySelector('h1')!; for (let i = 0; i < 20; i++) h.textContent = 'Правка ' + i; });
      await page.waitForTimeout(500);
      const n = await updates(page);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(2);
    });

    test('no updates after release()', async ({ page }) => {
      await page.evaluate(() => { window.harness.page!.release(); window.harness.el!.querySelector('h1')!.textContent = 'После release'; });
      await page.waitForTimeout(400);
      expect(await updates(page)).toBe(0);
    });

    test('element removed from the document keeps its texture', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const r = await page.evaluate(async () => {
        const h = window.harness, before = h.page!.texture;
        h.el!.querySelector('h1')!.textContent = 'Перед удалением'; h.el!.remove();
        await new Promise(res => setTimeout(res, 400));
        return { same: h.page!.texture === before, valid: h.gl!.isTexture(before!) };
      });
      expect(r).toEqual({ same: true, valid: true });
      expect(errors).toEqual([]);
    });
  });
}

test('late image load triggers an update', async ({ page, browserName }) => {
  // The src change itself is a DOM mutation (first update); the image arriving half a second later must cause another.
  await page.route('**/pic.svg?slow', async route => { await new Promise(r => setTimeout(r, 500)); await route.continue(); });
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
  await page.evaluate(() => { window.harness.el!.querySelector('img')!.src = '/lab/fixture/pic.svg?slow'; });
  await expect.poll(() => updates(page), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
  const ref = await page.locator('#stage .page').screenshot();
  const png = fromDataUrl((await page.evaluate(() => window.harness.snapshot())).png!);
  expect(diffRatio(png, ref)).toBeLessThanOrEqual(foLimit(browserName));
});

test('a stylesheet change reaches the fallback capture', async ({ page, browserName }) => {
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
  await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.page h1{color:#8a2b1d}'; document.head.append(s); });
  await expect.poll(() => updates(page)).toBeGreaterThan(0);
  const ref = await page.locator('#stage .page').screenshot();
  const png = fromDataUrl((await page.evaluate(() => window.harness.snapshot())).png!);
  expect(diffRatio(png, ref)).toBeLessThanOrEqual(foLimit(browserName));
});
