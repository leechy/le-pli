import { test, expect } from '@playwright/test';
import { diffRatio, foLimit, fromDataUrl, openHarness } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1700 } });

for (const dpr of [1, 2]) {
  test.describe(`@${dpr}x`, () => {
    test.use({ deviceScaleFactor: dpr });

    test('texture matches the live page', async ({ page, browserName }) => {
      await openHarness(page);
      const r = await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
      const ref = await page.locator('#stage .page').screenshot();
      expect(r.backend).toBe('foreign-object');
      expect(r.size).toEqual({ width: 600 * dpr, height: 800 * dpr });
      expect(r.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
      expect(diffRatio(fromDataUrl(r.png!), ref)).toBeLessThanOrEqual(foLimit(browserName));
    });

    test('fit none with centre alignment keeps the element size', async ({ page }) => {
      await openHarness(page);
      const r = await page.evaluate(() => window.harness.capture({ mode: 'outside', fit: 'none', align: { x: 'center', y: 'center' }, elSize: { width: 300, height: 400 } }));
      expect(r.rect).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
      expect(r.size).toEqual({ width: 300 * dpr, height: 400 * dpr });
    });
  });
}

test('fit contain centres a narrow page', async ({ page }) => {
  await openHarness(page);
  const r = await page.evaluate(() => window.harness.capture({ mode: 'outside', fit: 'contain', elSize: { width: 300, height: 800 } }));
  expect(r.rect).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
});

test('hidden element has no texture until it is shown and refreshed', async ({ page }) => {
  await openHarness(page);
  const hidden = await page.evaluate(() => window.harness.capture({ mode: 'outside', hidden: true }));
  expect(hidden.png).toBeNull();
  expect(hidden.size).toEqual({ width: 0, height: 0 });
  const shown = await page.evaluate(async () => { window.harness.show(); await window.harness.page!.refresh(); return window.harness.snapshot(); });
  expect(shown.png).not.toBeNull();
  expect(shown.size.width).toBeGreaterThan(0);
});

test.describe('@1x', () => {
  test.use({ deviceScaleFactor: 1 });
  test('texture is clamped to MAX_TEXTURE_SIZE', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', m => { if (m.type() === 'warning' && m.text().includes('texture')) warnings.push(m.text()); });
    await openHarness(page);
    const r = await page.evaluate(async () => { const s = await window.harness.capture({ mode: 'outside', maxTexture: 512 }); await window.harness.page!.refresh(); return s; });
    expect(r.size).toEqual({ width: 384, height: 512 });
    expect(warnings).toHaveLength(1);
  });
});

test('adding the same element twice returns the same page', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'outside', elSize: { width: 300, height: 400 }, fit: 'none' }));
  const r = await page.evaluate(() => {
    const h = window.harness, again = h.capturer!.add(h.el!, { index: 7, sheet: { width: 600, height: 800 }, fit: 'none', align: { x: 'end', y: 'end' } });
    return { same: again === h.page, index: again.index, rect: again.rect, textures: h.liveTextures() };
  });
  expect(r).toEqual({ same: true, index: 7, rect: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 }, textures: 1 });
});

test('release and dispose free textures', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
  const r = await page.evaluate(async () => {
    const h = window.harness, before = h.liveTextures();
    h.page!.release();
    const released = { textures: h.liveTextures(), texture: h.page!.texture };
    const again = h.capturer!.add(h.el!, { index: 0, sheet: { width: 600, height: 800 } }); await again.ready;
    const readded = h.liveTextures();
    h.capturer!.dispose();
    return { before, released, readded, disposed: h.liveTextures() };
  });
  expect(r).toEqual({ before: 1, released: { textures: 0, texture: null }, readded: 1, disposed: 0 });
});
