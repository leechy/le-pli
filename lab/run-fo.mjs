// Runs lab/fo.html (foreignObject capture only) in Chromium, Firefox and WebKit and diffs it against a browser screenshot.
// Usage: node lab/run-fo.mjs [chromium] [firefox] [webkit]
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const pw = require('playwright');
import fs from 'fs'; import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch'; import { serve } from './serve.mjs';
const names = process.argv.length > 2 ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit'];
const s = await serve(); fs.mkdirSync('lab/out', { recursive: true });
for (const name of names) {
  let b; try { b = await pw[name].launch(); } catch (e) { console.log(`\n=== ${name}: launch failed: ${e.message.split('\n')[0]}`); continue; }
  for (const dpr of [1, 2]) {
    const p = await b.newPage({ viewport: { width: 1900, height: 900 }, deviceScaleFactor: dpr });
    p.on('pageerror', e => console.log('[pageerror]', e.message));
    await p.goto(`http://127.0.0.1:${s.port}/lab/fo.html`);
    await p.waitForFunction(() => document.title === 'done', null, { timeout: 60000 });
    const out = await p.evaluate(() => window.__out);
    const refBuf = await p.locator('#ref > .page').screenshot(); fs.writeFileSync(`lab/out/fo-${name}-ref@${dpr}.png`, refBuf);
    const ref = PNG.sync.read(refBuf);
    console.log(`\n=== ${name} ${b.version()} DPR ${dpr} (${ref.width}x${ref.height})`);
    for (const k of ['first', 'warm']) {
      const buf = await p.locator('#' + k).screenshot(); fs.writeFileSync(`lab/out/fo-${name}-${k}@${dpr}.png`, buf);
      const img = PNG.sync.read(buf); let line = `${k.padEnd(6)} `;
      if (img.width !== ref.width || img.height !== ref.height) line += `SIZE ${img.width}x${img.height}`;
      else { const d = new PNG({ width: ref.width, height: ref.height });
        const n = pixelmatch(ref.data, img.data, d.data, ref.width, ref.height, { threshold: 0.1 });
        fs.writeFileSync(`lab/out/fo-${name}-diff-${k}@${dpr}.png`, PNG.sync.write(d));
        line += `visible diff ${(100 * n / (ref.width * ref.height)).toFixed(3)}%`; }
      console.log(line);
    }
    for (const k of ['prepareCss', 'coldCapture', 'warmUp', 'warmCapture', 'getImageData', 'toDataURL', 'webglUpload', 'bench'])
      if (out[k]) console.log(`${k.padEnd(12)} ${out[k].ok ? 'ok ' : 'FAIL'} ${String(out[k].ms).padStart(7)}ms ${out[k].err || ''}`);
    console.log(`img ${out.img}`);
    console.log(`webgl pixel ${out.webglPixel}  capture median ${out.captureMedianMs}ms${out.fatal ? '  FATAL ' + out.fatal : ''}`);
    await p.close();
  }
  await b.close();
}
s.close();
