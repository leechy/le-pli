import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..'), CORE = resolve(ROOT, 'packages/le-pli/dist'), EL = resolve(ROOT, 'packages/le-pli-element/dist');
test.describe.configure({ mode: 'serial', timeout: 180000 });
test.beforeAll(() => { execSync('npm run build', { cwd: ROOT, stdio: 'pipe' }); });

test('each package builds ES modules with type declarations', () => {
  for (const f of [`${CORE}/index.js`, `${CORE}/index.d.ts`, `${EL}/index.js`, `${EL}/define.js`, `${EL}/index.d.ts`, `${EL}/define.d.ts`]) expect(existsSync(f), f).toBe(true);
});

test('the element package imports the core instead of carrying it', () => {
  // Every module of the package: shared code of the two entries lands in a chunk of its own.
  const code = readdirSync(EL).filter(f => f.endsWith('.js')).map(f => readFileSync(`${EL}/${f}`, 'utf8')).join('\n');
  expect(code).toMatch(/from\s*["']le-pli["']/);
  expect(code).not.toContain('shader failed to compile'); // a string of the core's renderer
});

test('the built packages import on a server', async () => {
  const core = await import(pathToFileURL(`${CORE}/index.js`).href);
  const element = await import(pathToFileURL(`${EL}/index.js`).href);
  expect(typeof core.createBook).toBe('function');
  expect(typeof element.LePliElement).toBe('function');
});

test('the built stand registers the elements (define is not shaken out)', () => {
  execSync('npx vite build -c vite.stand.config.ts', { cwd: ROOT, stdio: 'pipe' });
  const assets = resolve(ROOT, 'dist-stand/assets');
  const code = readdirSync(assets).filter(f => f.endsWith('.js')).map(f => readFileSync(`${assets}/${f}`, 'utf8')).join('\n');
  expect(code).toMatch(/customElements\.define\(\s*["'`]le-pli["'`]/);
});

test('the built stand book works in a browser', async ({ page }) => {
  // Served from disk: the production bundle, with its tree-shaking, is what runs on le-pli.dev.
  const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' };
  await page.route('http://built.test/**', route => {
    const path = resolve(ROOT, 'dist-stand', new URL(route.request().url()).pathname.slice(1));
    if (!existsSync(path)) return route.fulfill({ status: 404 });
    return route.fulfill({ body: readFileSync(path), contentType: TYPES[path.split('.').pop()!] ?? 'application/octet-stream' });
  });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://built.test/book.html');
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  expect(await page.evaluate(() => (document.querySelector('le-pli') as HTMLElement & { pageCount: number }).pageCount)).toBe(16);
  expect(errors).toEqual([]);
});
