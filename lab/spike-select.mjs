// THROWAWAY SPIKE: text in a canvas (HTML-in-Canvas, page slotted into a shadow-root canvas as in <le-pli>):
// links by their real position, a double click on a word, the text under a point, and the WebGL path.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { serve } from './serve.mjs';
const s = await serve(), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1240, height: 820 } });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(`http://127.0.0.1:${s.port}/lab/spike-hic-dom.html`); await p.waitForFunction(() => document.title === 'done');
const link = await p.evaluate(() => { const a = document.getElementById('xb').querySelector('a'), r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await p.mouse.click(link.x, link.y); await p.waitForTimeout(100);
console.log('link click (by its real place) reached <a>:', (await p.evaluate(() => window.__out.clicks)).includes('B') ? 'yes' : 'NO');
const word = await p.evaluate(() => { const t = document.getElementById('xb').querySelectorAll('p')[1].firstChild, r = document.createRange(); r.setStart(t, 2); r.setEnd(t, 8); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
await p.mouse.dblclick(word.x, word.y); await p.waitForTimeout(100);
console.log('double click selects a word:', JSON.stringify(await p.evaluate(() => getSelection().toString())));
console.log('text under a point:', await p.evaluate(([x, y]) => { const c = document.caretPositionFromPoint?.(x, y); if (!c) return 'no caretPositionFromPoint';
  const r = document.createRange(); r.setStart(c.offsetNode, c.offset); r.setEnd(c.offsetNode, Math.min(c.offset + 12, c.offsetNode.length ?? c.offset)); return `${c.offsetNode.nodeName} at ${c.offset}: ${JSON.stringify(r.toString())}`; }, [word.x, word.y]));
console.log('…and in a margin:', await p.evaluate(([x, y]) => { const c = document.caretPositionFromPoint?.(x, y); if (!c) return 'none';
  const r = document.createRange(); r.setStart(c.offsetNode, c.offset); r.setEnd(c.offsetNode, c.offset); const rects = [...r.getClientRects()]; return `${c.offsetNode.nodeName}; the point is ${rects.some(q => Math.abs(q.left - x) < 30 && y >= q.top && y <= q.bottom) ? 'ON' : 'off'} the text`; }, [640, 30]));
await b.close(); s.close();
