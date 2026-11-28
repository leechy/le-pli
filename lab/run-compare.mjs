import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import fs from 'fs'; import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch'; import { serve } from './serve.mjs';
const s = await serve(); const b = await chromium.launch(); fs.mkdirSync('lab/out', { recursive: true });
for (const dpr of [1, 2]) {
  const p = await b.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: dpr });
  p.on('pageerror', e => console.log('[pageerror]', e.message));
  await p.goto(`http://127.0.0.1:${s.port}/lab/compare.html`);
  await p.waitForFunction(() => document.title === 'done', null, { timeout: 60000 });
  const refBuf = await p.locator('#ref > .page').screenshot(); fs.writeFileSync(`lab/out/ref@${dpr}.png`, refBuf);
  const ref = PNG.sync.read(refBuf); const { out, res } = await p.evaluate(() => ({ out: window.__out, res: window.__res }));
  console.log(`\n=== DPR ${dpr} (${ref.width}x${ref.height}) prepareCss ${out.foPrepareMs}ms, css ${out.foCssKB}KB`);
  for (const k of Object.keys(res)) {
    const buf = Buffer.from(res[k].split(',')[1], 'base64'); fs.writeFileSync(`lab/out/${k}@${dpr}.png`, buf);
    const img = PNG.sync.read(buf); let line = `${k.padEnd(6)} first ${String(out[k].first).padStart(7)}ms  median ${String(out[k].median).padStart(6)}ms  `;
    if (img.width !== ref.width || img.height !== ref.height) line += `SIZE ${img.width}x${img.height}`;
    else { const d = new PNG({ width: ref.width, height: ref.height }); const n = pixelmatch(ref.data, img.data, d.data, ref.width, ref.height, { threshold: 0.1 });
      let exact = 0; for (let i = 0; i < ref.data.length; i += 4) if (ref.data[i] !== img.data[i] || ref.data[i+1] !== img.data[i+1] || ref.data[i+2] !== img.data[i+2]) exact++;
      fs.writeFileSync(`lab/out/diff-${k}@${dpr}.png`, PNG.sync.write(d)); line += `visible diff ${(100 * n / (ref.width * ref.height)).toFixed(3)}%  any diff ${(100 * exact / (ref.width * ref.height)).toFixed(3)}%`; }
    console.log(line + (out[k].ret ? `  ret=${out[k].ret}` : ''));
  }
  await p.close();
}
await b.close(); s.close();
