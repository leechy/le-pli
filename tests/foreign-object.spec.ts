import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { diffRatio, foLimit, fromDataUrl } from './helpers/diff';

test.use({ viewport: { width: 1300, height: 1700 } });

async function open(page: Page) {
  await page.goto('/tests/pages/harness.html');
  await page.waitForFunction(() => document.title === 'ready');
}

for (const dpr of [1, 2]) {
  test.describe(`@${dpr}x`, () => {
    test.use({ deviceScaleFactor: dpr });
    test('capture matches the live page', async ({ page, browserName }) => {
      await open(page);
      const ref = await page.locator('#ref > .page').screenshot();
      const shot = fromDataUrl(await page.evaluate(() => window.harness.foImage({ warm: true })));
      expect(diffRatio(shot, ref)).toBeLessThanOrEqual(foLimit(browserName));
    });
  });
}

test('link keeps its underline', async ({ page }) => {
  await open(page);
  const box = await page.evaluate(() => {
    const p = document.querySelector('#ref > .page')!.getBoundingClientRect(), a = document.querySelector('#ref a')!.getBoundingClientRect();
    const s = devicePixelRatio; // the capture is in device pixels
    return { x: Math.round((a.left - p.left) * s), y: Math.round((a.top - p.top) * s), width: Math.round(a.width * s), height: Math.round(a.height * s), run: 60 * s };
  });
  const png = PNG.sync.read(fromDataUrl(await page.evaluate(() => window.harness.foImage({ warm: true }))));
  const isLink = (x: number, y: number) => { const i = (y * png.width + x) * 4;
    return Math.abs(png.data[i] - 47) <= 40 && Math.abs(png.data[i + 1] - 93) <= 40 && Math.abs(png.data[i + 2] - 138) <= 40; };
  // The underline is the only thing that gives a long unbroken horizontal run in the link colour.
  let longest = 0;
  for (let y = box.y + (box.height >> 1); y < box.y + box.height + 2; y++) {
    let run = 0;
    for (let x = box.x; x < box.x + box.width; x++) { run = isLink(x, y) ? run + 1 : 0; longest = Math.max(longest, run); }
  }
  expect(longest).toBeGreaterThanOrEqual(box.run);
});

test('a broken image does not reject the capture', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.harness.buildBrokenImagePage());
  const ref = await page.locator('#stage > .page').screenshot(); // the live page, with its image missing
  const shot = fromDataUrl(await page.evaluate(() => window.harness.foImage({ warm: true, stage: true })));
  expect(diffRatio(shot, ref)).toBeLessThanOrEqual(0.03); // capture succeeds and lays out like the live page; WebKit differs ~1.4% around the empty figure
});

test('a box of a fractional width is captured at that width, not rounded', async ({ page }) => {
  await open(page);
  // Two floats that just fit a 100.4 px box: rounded down to 100 px, the second one would drop to a second line.
  const px = await page.evaluate(async () => {
    const path = '/packages/le-pli/src/capture/foreign-object.ts'; // served by the test's dev server
    const { renderToImage } = await import(path) as typeof import('../packages/le-pli/src/capture/foreign-object');
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;width:100.4px;height:40px;background:#fff';
    box.innerHTML = '<div style="float:left;width:50.2px;height:20px;background:#f00"></div><div style="float:left;width:50.2px;height:20px;background:#00f"></div>';
    document.body.append(box);
    const image = await renderToImage(box, { scale: 1, css: '' });
    box.remove();
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
    const ctx = c.getContext('2d')!; ctx.drawImage(image, 0, 0);
    const at = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
    return { right: at(80, 10), below: at(20, 30) };
  });
  expect(px.right).toEqual([0, 0, 255]); // the blue one beside the red one
  expect(px.below).toEqual([255, 255, 255]); // nothing dropped below
});
