// Shared by the stand's command-line tools: a private dev server and a headless page that can run recordings.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { validateRecording } from '../recording.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = path.resolve(import.meta.dirname, '../..');
export const DATA = path.join(ROOT, 'stand/data');
export const OUT = path.join(ROOT, 'stand/out');

export function loadRecording(id) {
  const file = path.join(DATA, 'recordings', `${id}.json`);
  if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(file)) return null;
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  const reason = validateRecording(value); // files can come from the public database: never trust their shape
  if (reason) { console.error(`skipping ${id}: ${reason}`); return null; }
  return value;
}
export const allRecordingIds = () => {
  const dir = path.join(DATA, 'recordings');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort() : [];
};

/** Starts the stand's dev server on a free port and opens one of its pages in headless Chromium. */
export async function openPage(name) {
  process.chdir(ROOT);
  const server = await createServer({ configFile: path.join(ROOT, 'vite.stand.config.ts'), // the config sets root: 'stand', relative to the repository root
    logLevel: 'silent', server: { host: '127.0.0.1', port: 5190, strictPort: false } });
  await server.listen();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 });
    page.on('pageerror', e => console.error('[page error]', e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${name}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
    return { page, close: async () => { await browser.close(); await server.close(); } };
  } catch (e) { await browser?.close(); await server.close(); throw e; } // never leave a server or a browser behind
}
export const openReplayPage = () => openPage('replay.html');
