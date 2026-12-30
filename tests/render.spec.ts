import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { diffRatio, foLimit, fromDataUrl } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1900 } });

const PAPER = [0.98, 0.96, 0.92];
async function open(page: Page) { await page.goto('/tests/pages/render.html'); await page.waitForFunction(() => document.title === 'ready'); }
const frame = async (page: Page, o: Record<string, unknown>) => fromDataUrl((await page.evaluate(opts => window.render.frame(opts as never), o)).png);
/** Mean RGB of a region given in CSS pixels. */
function mean(png: PNG, dpr: number, x: number, y: number, w: number, h: number): number[] {
  const sum = [0, 0, 0]; let n = 0;
  for (let j = Math.round(y * dpr); j < Math.round((y + h) * dpr); j++) for (let i = Math.round(x * dpr); i < Math.round((x + w) * dpr); i++) {
    const k = (j * png.width + i) * 4; sum[0] += png.data[k]; sum[1] += png.data[k + 1]; sum[2] += png.data[k + 2]; n++;
  }
  return sum.map(v => v / n);
}
/** A copy of a region given in CSS pixels, as a PNG buffer. */
function crop(buf: Buffer, dpr: number, x: number, y: number, w: number, h: number): Buffer {
  const src = PNG.sync.read(buf), out = new PNG({ width: Math.round(w * dpr), height: Math.round(h * dpr) });
  PNG.bitblt(src, out, Math.round(x * dpr), Math.round(y * dpr), out.width, out.height, 0, 0);
  return PNG.sync.write(out);
}

for (const dpr of [1, 2]) {
  test.describe(`@${dpr}x`, () => {
    test.use({ deviceScaleFactor: dpr });

    test('flat sheet is drawn pixel for pixel (html-in-canvas)', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only');
      await open(page);
      const ref = await page.locator('#ref1').screenshot();
      expect(diffRatio(await frame(page, { mode: 'slot' }), ref)).toBe(0);
    });

    test('flat sheet matches the live page (fallback)', async ({ page, browserName }) => {
      await open(page);
      const ref = await page.locator('#ref1').screenshot();
      expect(diffRatio(await frame(page, { mode: 'outside' }), ref)).toBeLessThanOrEqual(foLimit(browserName));
    });

    test('a folded sheet shows the page underneath', async ({ page, browserName }) => {
      await open(page);
      const ref2 = await page.locator('#ref2').screenshot(), f = await frame(page, { mode: 'outside', fold: 40 });
      // Far from the fold (and from its shadow) the exposed area is page 2, exactly as it lies.
      expect(diffRatio(crop(f, dpr, 400, 0, 200, 800), crop(ref2, dpr, 400, 0, 200, 800))).toBeLessThanOrEqual(foLimit(browserName) * 4);
    });

    test('a raised flap casts a shadow on the page underneath', async ({ page }) => {
      await open(page);
      const ref2 = PNG.sync.read(await page.locator('#ref2').screenshot()), f = PNG.sync.read(await frame(page, { mode: 'outside', fold: 120 }));
      // The lamp is almost straight above the spine: a flap high enough throws its shadow past its edge (x = 285).
      const lit = mean(ref2, dpr, 301, 500, 5, 200), shaded = mean(f, dpr, 301, 500, 5, 200);
      expect(shaded[0]).toBeLessThan(lit[0] - 8);
    });

    test('a raised flap shades the sheet it belongs to, softly', async ({ page }) => {
      await open(page);
      // Folded at x = 450: the flap lies over 300..450, and left of it is the sheet's own front.
      // The lamp above the fold, or the flap would hide its own shadow.
      const shot = async (self: number) => PNG.sync.read(await frame(page, { mode: 'outside', fold: 60, foldAt: 450, perspective: 0, look: { self, light: [-0.5, 0.08] } }));
      const lit = await shot(0), shaded = await shot(1);
      const dark = Array.from({ length: 60 }, (_, k) => mean(lit, dpr, 298 - k, 450, 1, 300)[0] - mean(shaded, dpr, 298 - k, 450, 1, 300)[0]);
      expect(dark[0]).toBeGreaterThan(12);
      expect(dark.slice(1).filter((d, k) => d < dark[k] - 0.3).length).toBeGreaterThan(8);
      expect(dark[59]).toBeLessThan(0.5);
    });

    test('a sheet with nothing above it is not shaded by itself', async ({ page }) => {
      await open(page);
      const shot = async (self: number) => frame(page, { mode: 'outside', lift: 200, look: { self } });
      expect(diffRatio(await shot(0), await shot(1))).toBe(0);
    });

    test('a sheet pressed flat but moved shows its edge', async ({ page }) => {
      await open(page);
      const ref2 = PNG.sync.read(await page.locator('#ref2').screenshot()), f = PNG.sync.read(await frame(page, { mode: 'outside', shift: -40 }));
      // The sheet's right edge lies at x = 560: right past it, page 2 lies in the sheet's thin contact shadow.
      const lit = mean(ref2, dpr, 560, 300, 3, 300), shaded = mean(f, dpr, 560, 300, 3, 300);
      expect(shaded[0]).toBeLessThan(lit[0] - 6);
    });

    test('the shadow fades out softly', async ({ page }) => {
      await open(page);
      // A sheet well above the page: its shadow is wide and its edge soft.
      const ref2 = PNG.sync.read(await page.locator('#ref2').screenshot()), f = PNG.sync.read(await frame(page, { mode: 'outside', fold: 200 }));
      // How much the shadow darkens each column beyond the flap's edge (x = 300), against page 2 without it.
      const dark = Array.from({ length: 40 }, (_, k) => mean(ref2, dpr, 301 + k, 450, 1, 300)[0] - mean(f, dpr, 301 + k, 450, 1, 300)[0]);
      expect(Math.max(...dark)).toBeGreaterThan(8);
      // A hard edge stays even and then drops at once; a soft one fades column after column.
      expect(dark.slice(1).filter((d, k) => d < dark[k] - 0.3).length).toBeGreaterThan(8);
    });

    test('a higher sheet casts a larger and softer shadow', async ({ page }) => {
      await open(page);
      const ref2 = PNG.sync.read(await page.locator('#ref2').screenshot());
      /** Columns past the flap's edge (x = 300) that its shadow visibly darkens. */
      const reach = async (fold: number) => {
        const f = PNG.sync.read(await frame(page, { mode: 'outside', fold, perspective: 0 }));
        return Array.from({ length: 150 }, (_, k) => mean(ref2, dpr, 301 + k, 450, 1, 300)[0] - mean(f, dpr, 301 + k, 450, 1, 300)[0]).filter(d => d > 2).length;
      };
      const low = await reach(15), high = await reach(200);
      expect(high).toBeGreaterThan(low + 20);
    });

        test('the back side is the front seen through the paper: mirrored and paler', async ({ page }) => {
      await open(page);
      const ref1 = PNG.sync.read(await page.locator('#ref1').screenshot()), f = PNG.sync.read(await frame(page, { mode: 'outside', fold: 40, perspective: 0, showThrough: 0.5 }));
      // The flap covers x 0..300; at x it shows the material point 600 − x. Compare a block of the heading area.
      const got = mean(f, dpr, 60, 40, 180, 60), front = mean(ref1, dpr, 600 - 60 - 180, 40, 180, 60);
      const expected = front.map((v, i) => (v + PAPER[i] * 255) / 2);
      for (let i = 0; i < 3; i++) expect(Math.abs(got[i] - expected[i])).toBeLessThan(6);
      // And it is a mirror image, not a copy: the left edge of the block matches the right edge of the source.
      const a = mean(f, dpr, 60, 40, 30, 60), b = mean(ref1, dpr, 600 - 60 - 30, 40, 30, 60);
      expect(Math.abs(a[0] - (b[0] + PAPER[0] * 255) / 2)).toBeLessThan(8);
    });
  });
}

test('flat sheet is exact for any perspective', async ({ page }) => {
  await open(page);
  const frames = [];
  for (const perspective of [0, 0.4, 1]) frames.push((await frame(page, { mode: 'outside', perspective })).toString('base64'));
  expect(frames[1]).toBe(frames[0]);
  expect(frames[2]).toBe(frames[0]);
});

test('perspective magnifies what is lifted', async ({ page }) => {
  await open(page);
  const flat = await frame(page, { mode: 'outside', lift: 150, perspective: 0 }), deep = await frame(page, { mode: 'outside', lift: 150, perspective: 1 });
  expect(diffRatio(deep, flat)).toBeGreaterThan(0.01);
});

test('a tilted sheet is shaded', async ({ page }) => {
  await open(page);
  const dpr = await page.evaluate(() => devicePixelRatio);
  const flat = PNG.sync.read(await frame(page, { mode: 'outside', perspective: 0 })), tilted = PNG.sync.read(await frame(page, { mode: 'outside', lift: 300, perspective: 0 }));
  // The left half stays flat and keeps its brightness; the right half, tilted 45°, is darker.
  const still = mean(tilted, dpr, 20, 700, 200, 60), was = mean(flat, dpr, 20, 700, 200, 60);
  for (let i = 0; i < 3; i++) expect(Math.abs(still[i] - was[i])).toBeLessThan(1); // filtered instead of copied, but not shaded
  expect(mean(tilted, dpr, 380, 700, 200, 60)[0]).toBeLessThan(mean(flat, dpr, 380, 700, 200, 60)[0] - 10);
});

/** How much neighbouring pixels differ, on average: sharp text has a lot of it, blurred text little. */
function detail(png: PNG, dpr: number, x: number, y: number, w: number, h: number): number {
  let sum = 0, n = 0;
  for (let j = Math.round(y * dpr); j < Math.round((y + h) * dpr); j++) for (let i = Math.round(x * dpr); i < Math.round((x + w) * dpr) - 1; i++) {
    const k = (j * png.width + i) * 4; sum += Math.abs(png.data[k] - png.data[k + 4]); n++;
  }
  return sum / n;
}

test('a lifted sheet goes out of focus, and only where it is lifted', async ({ page }) => {
  await open(page);
  const dpr = await page.evaluate(() => devicePixelRatio);
  const sharp = PNG.sync.read(await frame(page, { mode: 'outside', lift: 300, perspective: 0, look: { focus: 0 } }));
  const soft = PNG.sync.read(await frame(page, { mode: 'outside', lift: 300, perspective: 0, look: { focus: 3 } }));
  // The right half rises to 300 px at its edge: near the edge the text is blurred …
  expect(detail(soft, dpr, 480, 200, 100, 400)).toBeLessThan(detail(sharp, dpr, 480, 200, 100, 400) * 0.6);
  // … the half that lies on the page is exactly as sharp as before.
  expect(detail(soft, dpr, 20, 200, 200, 400)).toBeCloseTo(detail(sharp, dpr, 20, 200, 200, 400), 5);
});

test('highlights are drawn over a flat page', async ({ page }) => {
  await open(page);
  const dpr = await page.evaluate(() => devicePixelRatio);
  // The folded flap covers x 0..300; the page underneath shows from 300 on: mark (400, 60) 100 × 20 in half red.
  const plain = PNG.sync.read(await frame(page, { mode: 'outside', fold: 40 }));
  const marked = PNG.sync.read(await frame(page, { mode: 'outside', fold: 40, highlights: [{ page: 'under', rects: [{ x: 400 / 600, y: 60 / 800, width: 100 / 600, height: 20 / 800 }], color: [1, 0, 0, 0.5] }] }));
  const was = mean(plain, dpr, 430, 65, 40, 10), now = mean(marked, dpr, 430, 65, 40, 10);
  expect(now[0]).toBeCloseTo((was[0] + 255) / 2, -1);
  expect(now[1]).toBeCloseTo(was[1] / 2, -1);
  const outside = mean(marked, dpr, 430, 100, 40, 10), before = mean(plain, dpr, 430, 100, 40, 10);
  for (let i = 0; i < 3; i++) expect(Math.abs(outside[i] - before[i])).toBeLessThan(1);
});

test('draw leaves GL state as it found it', async ({ page }) => {
  await open(page);
  expect((await page.evaluate(() => window.render.frame({ mode: 'outside', fold: 40, checkState: true }))).stateRestored).toBe(true);
});
