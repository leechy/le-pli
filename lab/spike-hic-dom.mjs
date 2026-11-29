// THROWAWAY SPIKE runner for lab/spike-hic-dom.html (Chromium only: needs HTML-in-Canvas).
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs'; import { serve } from './serve.mjs';
const s = await serve(), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1240, height: 820 } });
p.on('pageerror', e => console.log('[pageerror]', e.message)); p.on('console', m => m.type() === 'error' && console.log('[console]', m.text()));
await p.goto(`http://127.0.0.1:${s.port}/lab/spike-hic-dom.html`); await p.waitForFunction(() => document.title === 'done');
fs.mkdirSync('lab/out', { recursive: true });
for (const [k, x0] of [['A', 0], ['B', 620]]) {
  const o = await p.evaluate(k => window.__out[k], k), before = await p.evaluate(k => window.__sum(k), k);
  console.log(`\n=== ${k}: paints ${o.paints}, drawElementImage returned ${o.ret}, error ${o.err}`);
  console.log(`drawn: ${before.ink ? 'yes' : 'NO (canvas empty)'}`);
  console.log('element under pointer (text):', await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && `${e.tagName}.${e.className}`; }, [x0 + 300, 350]));
  // drag across one line of the second paragraph
  await p.mouse.move(x0 + 80, 349); await p.mouse.down(); await p.mouse.move(x0 + 250, 349, { steps: 8 }); await p.mouse.move(x0 + 430, 349, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const sel = await p.evaluate(() => getSelection().toString()), after = await p.evaluate(k => window.__sum(k), k);
  console.log(`selection: ${JSON.stringify(sel)}`);
  console.log(`selection highlight repainted into canvas: ${after.s !== before.s ? 'yes' : 'NO'}`);
  await p.screenshot({ path: `lab/out/spike-hic-dom-${k}.png`, clip: { x: x0, y: 300, width: 600, height: 120 } });
  await p.mouse.click(x0 + 455, 594); await p.waitForTimeout(100);
  console.log('link click reached <a>:', (await p.evaluate(() => window.__out.clicks)).includes(k) ? 'yes' : 'NO');
  await p.mouse.click(x0 + 300, 20);
}
await b.close(); s.close();
