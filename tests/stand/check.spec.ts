import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';

test('check page captures a page and reports the result', async ({ page }) => {
  await page.goto(`${STAND}/check.html`);
  await page.waitForFunction(() => document.title === 'done', null, { timeout: 20000 });
  const report = await page.evaluate(() => (window as unknown as { __check: { id: string; device: { dpr: number }; results: Record<string, unknown> } }).__check);
  const file = path.resolve('stand/data/checks', `${report.id}.json`);
  try {
    const dpr = report.device.dpr;
    expect(report.results.error).toBeNull();
    expect(report.results.webgl2).toBe(true);
    expect(['html-in-canvas', 'foreign-object']).toContain(report.results.backend);
    expect(report.results.size).toEqual({ width: 600 * dpr, height: 800 * dpr });
    expect(typeof report.results.readyMs).toBe('number');
    expect(typeof report.results.maxTextureSize).toBe('number');
    // The texture really holds the page: nothing empty, light paper, more than one colour.
    const pixels = report.results.pixels as { filled: number; brightness: number; colours: number };
    expect(pixels.filled).toBe(1); expect(pixels.brightness).toBeGreaterThan(150); expect(pixels.colours).toBeGreaterThan(2);
    // … and the renderer puts it on the canvas in each of its three ways of drawing a page.
    const drawn = report.results.drawn as Record<string, { filled: number; brightness: number; colours: number; glError: number }>;
    for (const way of ['under', 'flat', 'lifted']) { expect(drawn[way].glError, way).toBe(0); expect(drawn[way].brightness, way).toBeGreaterThan(150); expect(drawn[way].colours, way).toBeGreaterThan(2); }
    // Saved through the store, and both the live page and its texture are on screen.
    await expect(page.locator('[data-ui=status]')).toHaveText('saved');
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).results.backend).toBe(report.results.backend);
    await expect(page.locator('#ref .page')).toBeVisible();
    await expect(page.locator('canvas#shot')).toBeVisible();
    const lit = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('canvas#shot')!; const d = c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data; return d[3]; });
    expect(lit).toBe(255); // the texture really was drawn
  } finally { fs.rmSync(file, { force: true }); }
});
