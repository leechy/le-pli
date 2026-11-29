// THROWAWAY SPIKE runner for lab/spike-hic-webgl.html (plan task 1). Chromium only.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs'; import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch'; import { serve } from './serve.mjs';
const s = await serve(), b = await chromium.launch(); fs.mkdirSync('lab/out', { recursive: true });
for (const dpr of [1, 2]) {
  const p = await b.newPage({ viewport: { width: 1000, height: 1700 }, deviceScaleFactor: dpr });
  p.on('pageerror', e => console.log('[pageerror]', e.message));
  await p.goto(`http://127.0.0.1:${s.port}/lab/spike-hic-webgl.html`); await p.waitForFunction(() => document.title === 'done', null, { timeout: 30000 });
  const out = await p.evaluate(() => window.__out);
  for (const i of [0, 1]) {
    const ref = PNG.sync.read(await p.locator('#ref' + i).screenshot()), buf = Buffer.from(out.pages[i].split(',')[1], 'base64'), img = PNG.sync.read(buf);
    fs.writeFileSync(`lab/out/spike-webgl-page${i}@${dpr}.png`, buf);
    if (img.width !== ref.width || img.height !== ref.height) { console.log(`DPR ${dpr} page ${i}: SIZE ${img.width}x${img.height} vs ${ref.width}x${ref.height}`); continue; }
    const d = new PNG({ width: ref.width, height: ref.height }), n = pixelmatch(ref.data, img.data, d.data, ref.width, ref.height, { threshold: 0.1 });
    fs.writeFileSync(`lab/out/spike-webgl-diff${i}@${dpr}.png`, PNG.sync.write(d));
    console.log(`DPR ${dpr} page ${i} (${img.width}x${img.height}): visible diff ${(100 * n / (ref.width * ref.height)).toFixed(3)}%`);
  }
  console.log(`DPR ${dpr} GL errors: ${out.errors.length ? out.errors.join('; ') : 'none'} (paints ${out.paints})`);
  await p.close();
}
await b.close(); s.close();
