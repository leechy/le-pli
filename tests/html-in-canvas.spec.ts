import { test, expect } from '@playwright/test';
import { diffRatio, foLimit, fromDataUrl, openHarness } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1700 } });

for (const dpr of [1, 2]) {
  test.describe(`@${dpr}x`, () => {
    test.use({ deviceScaleFactor: dpr });
    for (const mode of ['canvas-child', 'slot'] as const) {
      test(`page as ${mode} is captured exactly`, async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
        await openHarness(page);
        const ref = await page.locator('#ref > .page').screenshot();
        const r = await page.evaluate(m => window.harness.capture({ mode: m }), mode);
        expect(r.backend).toBe('html-in-canvas');
        expect(r.size).toEqual({ width: 600 * dpr, height: 800 * dpr });
        expect(diffRatio(fromDataUrl(r.png!), ref)).toBe(0);
      });
    }
  });
}

test('element outside the canvas uses the fallback', async ({ page, browserName }) => {
  await openHarness(page);
  const r = await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
  const ref = await page.locator('#stage .page').screenshot();
  expect(r.backend).toBe('foreign-object');
  expect(diffRatio(fromDataUrl(r.png!), ref)).toBeLessThanOrEqual(foLimit(browserName));
});

test('a snapshot that comes out empty is not trusted: the page is captured the other way', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  const ref = await page.locator('#ref > .page').screenshot();
  const r = await page.evaluate(() => window.harness.capture({ mode: 'canvas-child', blankSnapshots: true }));
  expect(r.ready).toBe('resolved');
  expect(r.backend).toBe('foreign-object');
  expect(diffRatio(fromDataUrl(r.png!), ref)).toBeLessThanOrEqual(foLimit(browserName));
});

test('a page with nothing across its middle is not mistaken for an empty snapshot', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  const r = await page.evaluate(() => window.harness.capture({ mode: 'canvas-child', sparse: true }));
  expect(r.backend).toBe('html-in-canvas');
});

test('a page whose snapshot goes empty while another page is being captured is still captured again', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'canvas-child', plainFirst: true, plainGoesBlank: true }));
  await page.waitForTimeout(800);
  const plain = await page.evaluate(() => ({ backend: window.harness.plain!.backend, hasTexture: !!window.harness.plain!.texture }));
  expect(plain).toEqual({ backend: 'foreign-object', hasTexture: true });
});

test('the fallback can be asked for, even for a page inside the canvas', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  const ref = await page.locator('#ref > .page').screenshot();
  const r = await page.evaluate(() => window.harness.capture({ mode: 'canvas-child', forceFallback: true }));
  expect(r.backend).toBe('foreign-object');
  expect(diffRatio(fromDataUrl(r.png!), ref)).toBeLessThanOrEqual(foLimit(browserName));
});

test('module sets the drawable attributes itself', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'slot' }));
  const attrs = await page.evaluate(() => ({
    el: window.harness.el!.hasAttribute('drawable'),
    canvas: (window.harness.gl!.canvas as HTMLCanvasElement).getAttribute('content'),
  }));
  expect(attrs).toEqual({ el: true, canvas: 'drawable' });
});

test('refresh on the html-in-canvas path notifies once', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'slot' }));
  const r = await page.evaluate(async () => { const h = window.harness; let after = 0; h.capturer!.onaftercapture = () => { after++; };
    h.updates = 0; await h.page!.refresh(); return { updates: h.updates, after }; });
  expect(r).toEqual({ updates: 1, after: 1 });
});
