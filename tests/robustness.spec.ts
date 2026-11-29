// Cases found by the whole-branch review: each test reproduces one finding.
import { test, expect, type Page } from '@playwright/test';
import { diffRatio, foLimit, fromDataUrl, openHarness } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1700 } });

const chromiumOnly = (browserName: string) => test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
const addStyle = (page: Page, css: string, media = '') => page.evaluate(([c, m]) => {
  const s = document.createElement('style'); s.textContent = c; if (m) s.media = m; document.head.append(s);
}, [css, media]);
/** Captures in 'outside' mode and compares the texture with the live element. */
async function expectMatchesLive(page: Page, browserName: string, opts: Record<string, unknown> = {}) {
  const r = await page.evaluate(o => window.harness.capture({ mode: 'outside', ...o }), opts);
  const ref = await page.locator('#stage .page').screenshot();
  expect(r.png).not.toBeNull();
  expect(diffRatio(fromDataUrl(r.png!), ref)).toBeLessThanOrEqual(foLimit(browserName));
  return r;
}

test.describe('stylesheets in the fallback', () => {
  test('an ampersand in the CSS does not break the capture', async ({ page, browserName }) => {
    await openHarness(page);
    await addStyle(page, '.x{color:red;&:hover{color:blue}} .y::before{content:"a & b < c"}');
    await expectMatchesLive(page, browserName);
  });

  test('print and disabled stylesheets are not applied', async ({ page, browserName }) => {
    await openHarness(page);
    await addStyle(page, '.page h1{color:#00f}', 'print');
    await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.page h1{color:#0a0}'; document.head.append(s); s.sheet!.disabled = true; });
    await expectMatchesLive(page, browserName);
  });

  test('an @import after other stylesheets is followed', async ({ page, browserName }) => {
    await openHarness(page);
    await addStyle(page, '@import url("/tests/pages/imported.css");');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#ref h1')!).color === 'rgb(47, 93, 138)');
    await expectMatchesLive(page, browserName);
  });

  test('adopted stylesheets are captured', async ({ page, browserName }) => {
    await openHarness(page);
    await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('.page h1{color:#8a2b1d}'); document.adoptedStyleSheets = [s]; });
    await expectMatchesLive(page, browserName);
  });

  test('a rule added with insertRule shows up after refresh()', async ({ page, browserName }) => {
    await openHarness(page);
    await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
    await page.evaluate(async () => { document.styleSheets[0].insertRule('.page h1{color:#8a2b1d}', document.styleSheets[0].cssRules.length); await window.harness.page!.refresh(); });
    const ref = await page.locator('#stage .page').screenshot();
    const png = fromDataUrl((await page.evaluate(() => window.harness.snapshot())).png!);
    expect(diffRatio(png, ref)).toBeLessThanOrEqual(foLimit(browserName));
  });
});

test.describe('fonts', () => {
  for (const mode of ['outside', 'slot'] as const) {
    test(`ready waits for a font that is still downloading (${mode})`, async ({ page, browserName }) => {
      if (mode === 'slot') chromiumOnly(browserName);
      await page.route('**/*late', async route => { await new Promise(r => setTimeout(r, 600)); await route.continue(); });
      await openHarness(page);
      const r = await page.evaluate(m => window.harness.capture({ mode: m, lateFont: true }), mode);
      expect(r.ready).toBe('resolved');
      expect(r.fontsAtReady).toBe('loaded');
    });
  }

  test('a second page gets its fonts even when the first used none', async ({ page, browserName }) => {
    await openHarness(page);
    await expectMatchesLive(page, browserName, { plainFirst: true });
  });
});

test('page sized and positioned from outside is captured as laid out', async ({ page, browserName }) => {
  await openHarness(page);
  const r = await expectMatchesLive(page, browserName, { outerLayout: true });
  const dpr = await page.evaluate(() => devicePixelRatio);
  expect(r.size).toEqual({ width: 600 * dpr, height: 800 * dpr });
});

test('refresh() on a removed element keeps the texture', async ({ page }) => {
  await openHarness(page);
  await page.evaluate(() => window.harness.capture({ mode: 'outside' }));
  const r = await page.evaluate(async () => { const h = window.harness, before = h.page!.texture; h.el!.remove(); await h.page!.refresh();
    return { same: h.page!.texture === before, valid: h.gl!.isTexture(before!) }; });
  expect(r).toEqual({ same: true, valid: true });
});

test('fallback leaves UNPACK_FLIP_Y as the renderer set it', async ({ page, browserName }) => {
  await openHarness(page);
  const r = await expectMatchesLive(page, browserName, { flipY: true });
  expect(r.flipY).toBe(true);
});

test.describe('html-in-canvas', () => {
  test.beforeEach(({ browserName }) => chromiumOnly(browserName));

  test('texture is top-down even when the renderer leaves UNPACK_FLIP_Y set', async ({ page }) => {
    await openHarness(page);
    const ref = await page.locator('#ref > .page').screenshot();
    const r = await page.evaluate(() => window.harness.capture({ mode: 'slot', flipY: true }));
    expect(diffRatio(fromDataUrl(r.png!), ref)).toBe(0);
    expect(r.flipY).toBe(true);
  });

  test('showing and hiding a page notifies', async ({ page }) => {
    await openHarness(page);
    const hidden = await page.evaluate(() => window.harness.capture({ mode: 'slot', hidden: true }));
    expect(hidden.png).toBeNull();
    await page.evaluate(() => window.harness.show());
    await expect.poll(() => page.evaluate(() => window.harness.updates)).toBeGreaterThanOrEqual(1);
    expect((await page.evaluate(() => window.harness.snapshot())).png).not.toBeNull();
    const before = await page.evaluate(() => window.harness.updates);
    await page.evaluate(() => { window.harness.el!.style.display = 'none'; });
    await expect.poll(() => page.evaluate(() => window.harness.updates)).toBeGreaterThan(before);
    expect(await page.evaluate(() => window.harness.page!.texture)).toBeNull();
  });

  test.describe('@1x', () => {
    test.use({ deviceScaleFactor: 1 });
    test('a page over MAX_TEXTURE_SIZE falls back and is scaled down', async ({ page }) => {
      await openHarness(page);
      const r = await page.evaluate(() => window.harness.capture({ mode: 'slot', maxTexture: 512 }));
      expect(r.ready).toBe('resolved');
      expect(r.backend).toBe('foreign-object');
      expect(r.size).toEqual({ width: 384, height: 512 });
      expect(r.png).not.toBeNull();
    });
  });

  test('ready resolves when the canvas is not in the document', async ({ page }) => {
    await openHarness(page);
    const r = await page.evaluate(() => window.harness.capture({ mode: 'slot', detached: true }));
    expect(r.ready).toBe('resolved');
    expect(r.png).toBeNull();
  });

  test('two pages in one canvas: lifecycle and textures', async ({ page }) => {
    await openHarness(page);
    await page.evaluate(() => window.harness.capture({ mode: 'slot', plainFirst: true }));
    const r = await page.evaluate(() => {
      const h = window.harness, two = h.liveTextures();
      const again = h.capturer!.add(h.el!, { index: 5, sheet: { width: 600, height: 800 } });
      const same = again === h.page, afterAgain = h.liveTextures();
      h.page!.release(); const afterRelease = h.liveTextures();
      h.capturer!.dispose();
      return { two, same, afterAgain, afterRelease, afterDispose: h.liveTextures() };
    });
    expect(r).toEqual({ two: 2, same: true, afterAgain: 2, afterRelease: 1, afterDispose: 0 });
  });
});
