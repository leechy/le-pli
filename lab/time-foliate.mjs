// node lab/time-foliate.mjs [chromium|webkit|firefox] [base url]: how long a novel takes to open, to set anew and to leaf through.
// Needs the stand's dev server: npx vite -c vite.stand.config.ts --host 127.0.0.1 --port 5389
import { chromium, firefox, webkit } from 'playwright';
import { epub } from '../stand/epub/make.mjs';

const name = process.argv[2] ?? 'chromium', base = process.argv[3] ?? 'http://127.0.0.1:5389';
const WORDS = 'a leaf bends where the hand asks and lies down when the hand has gone while another waits its turn beneath with all its words in order'.split(' ');
const chapter = (n, count) => ({ id: `c${n}`, title: `Chapter ${n}`, body: `<h1>Chapter ${n}</h1>${Array.from({ length: count }, (_, k) => `<p>${Array.from({ length: 60 + ((k * 17) % 60) }, (_, i) => WORDS[(i * 7 + k) % WORDS.length]).join(' ')} <em>${k}</em>.</p>`).join('')}` });
const css = 'p{margin:0;text-indent:1.4em;text-align:justify;hyphens:auto} body{font-family:Georgia,serif;line-height:1.5}';
const books = { 'novel, 40 chapters': Array.from({ length: 40 }, (_, n) => chapter(n + 1, 36)), 'the same in one file': [chapter(1, 40 * 36)] };
const browser = await { chromium, firefox, webkit }[name].launch();
try {
  for (const [title, chapters] of Object.entries(books)) {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    page.on('pageerror', e => console.log('error', e.message));
    await page.goto(`${base}/epub-test.html`); await page.waitForFunction(() => document.title === 'ready');
    const chars = chapters.reduce((a, c) => a + c.body.replace(/<[^>]*>/g, '').length, 0);
    const r = await page.evaluate(async b64 => {
      const t = epubTest, wait = ms => new Promise(f => setTimeout(f, ms)), out = {};
      let longest = 0, last = performance.now(), on = true; (function tick() { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (on) requestAnimationFrame(tick); })();
      const calls = async f => { longest = 0; last = performance.now(); const a = performance.now(); await f(); return Math.round(performance.now() - a); };
      const s = await t.show(b64); out.shown = Math.round(s.shown); out.complete = Math.round(s.complete); out.pages = s.pages; out.longestFrameOpening = Math.round(longest);
      await wait(1500);
      await t.open.goTo({ index: t.open.book.sections.length >> 1, fraction: 0.5 }); while (t.el.turning) await wait(20); await wait(1500);
      out.restyleShown = await calls(() => t.open.setStyles('html{font-size:115% !important}')); await t.open.complete; await wait(1500);
      out.jump = await calls(async () => { await t.open.goTo({ index: 0 }); while (t.el.turning) await wait(10); }); out.longestFrameJump = Math.round(longest); await wait(1500);
      out.turns = await calls(async () => { for (let i = 0; i < 5; i++) { t.el.next(); while (t.el.turning) await wait(10); } }); out.longestFrameTurns = Math.round(longest); on = false;
      return out;
    }, epub({ title, chapters, files: { 'style.css': css } }).toString('base64'));
    console.log(name, title, chars, 'letters', JSON.stringify(r)); await page.close();
  }
} finally { await browser.close(); }
