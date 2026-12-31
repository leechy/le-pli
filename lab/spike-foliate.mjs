// node lab/spike-foliate.mjs [chromium|webkit|firefox] [base url]: numbers for the le-pli-foliate design note.
// Needs the root dev server: npx vite --host 127.0.0.1 --port 5387
import { chromium, firefox, webkit } from 'playwright';

const name = process.argv[2] ?? 'chromium', base = process.argv[3] ?? 'http://127.0.0.1:5387';
const browser = await { chromium, firefox, webkit }[name].launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('error', e.message));
  await page.goto(`${base}/lab/spike-foliate.html${process.argv[4] ?? ""}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
  console.log(name, browser.version(), JSON.stringify(await page.evaluate(() => window.spike()), null, 1));
} finally { await browser.close(); }
