import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..'), DIST = resolve(ROOT, 'packages/le-pli/dist');
test.describe.configure({ mode: 'serial', timeout: 180000 });
test.beforeAll(() => { execSync('npm run build', { cwd: ROOT, stdio: 'pipe' }); });

const WAYS_IN = ['index', 'define', 'autoplay', 'boot', 'core', 'react', 'vue'];
test('the package builds an ES module with type declarations for each way in', () => {
  for (const name of WAYS_IN) for (const f of [`${DIST}/${name}.js`, `${DIST}/${name}.d.ts`]) expect(existsSync(f), f).toBe(true);
  // Every file the package names for a way in is there, whatever the condition it is named under.
  const { exports } = JSON.parse(readFileSync(resolve(ROOT, 'packages/le-pli/package.json'), 'utf8')) as { exports: Record<string, Record<string, string>> };
  for (const [way, files] of Object.entries(exports)) { expect(files.types, way).toBeTruthy(); for (const f of Object.values(files)) expect(existsSync(resolve(ROOT, 'packages/le-pli', f)), f).toBe(true); }
});

test('the start before the library does not carry the library', () => {
  // (What the entry itself holds; a chunk it shares is the constants it needs.)
  const code = readFileSync(`${DIST}/boot.js`, 'utf8');
  expect(code).not.toContain('shader failed to compile'); // a string of the renderer
  expect(code.length).toBeLessThan(20000);
});

test('the built package imports on a server, every way in but define', async () => {
  const [book, core, boot, autoplay] = await Promise.all(['index', 'core', 'boot', 'autoplay'].map(name => import(pathToFileURL(`${DIST}/${name}.js`).href)));
  expect(typeof core.createBook).toBe('function');
  expect(typeof book.LePliElement).toBe('function'); expect(typeof book.define).toBe('function');
  expect(typeof autoplay.createAutoplay).toBe('function');
  expect(boot.bootScript()).toContain('le-pli:not(:defined)'); expect(boot.BOOT_CSS).toContain(':not(:defined)');
});

test('the book for React does not carry React, begins with use client, and imports on a server', async () => {
  const code = readFileSync(`${DIST}/react.js`, 'utf8');
  expect(code.startsWith(`"use client"`) || code.startsWith(`'use client'`)).toBe(true);
  expect(code).toMatch(/from\s*["']react["']/); expect(code.length).toBeLessThan(10000);
  // (Only that file says so: the others are for a server as well.)
  for (const name of ['index', 'define', 'boot', 'core', 'autoplay']) expect(readFileSync(`${DIST}/${name}.js`, 'utf8')).not.toContain('use client');
  const { peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync(resolve(ROOT, 'packages/le-pli/package.json'), 'utf8'));
  expect(peerDependencies.react).toBeTruthy(); expect(peerDependenciesMeta.react.optional).toBe(true);
  const react = await import(pathToFileURL(`${DIST}/react.js`).href);
  expect(typeof react.LePli).toBe('object'); expect(typeof react.LePliPage).toBe('object');
});

test('the book for Vue does not carry Vue and renders on a server', async () => {
  const code = readFileSync(`${DIST}/vue.js`, 'utf8');
  expect(code).toMatch(/from\s*["']vue["']/); expect(code.length).toBeLessThan(12000); expect(code).not.toContain('use client');
  const [{ LePli, LePliPage }, { createSSRApp, h }, { renderToString }] = await Promise.all([import(pathToFileURL(`${DIST}/vue.js`).href), import('vue'), import('vue/server-renderer')]);
  const html = await renderToString(createSSRApp({ render: () => h(LePli, { coverTitle: 'T' }, () => [h(LePliPage, null, () => 'one')]) }));
  expect(html).toMatch(/<le-pli[^>]*cover-title="T"/); expect(html).toContain('<le-pli-page>one</le-pli-page>'); expect(html).toContain('le-pli:not(:defined)');
});

test('the books for Svelte and Solid go in as they were written, for whoever uses them to compile', () => {
  const { exports, peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync(resolve(ROOT, 'packages/le-pli/package.json'), 'utf8'));
  for (const f of [exports['./svelte'].svelte, exports['./svelte'].types, exports['./solid'].solid, exports['./solid'].types, './dist/svelte/LePli.svelte', './dist/svelte/LePliPage.svelte']) expect(existsSync(resolve(ROOT, 'packages/le-pli', f)), f).toBe(true);
  const svelte = readFileSync(`${DIST}/svelte/LePli.svelte`, 'utf8'), solid = readFileSync(`${DIST}/solid.jsx`, 'utf8');
  // Svelte's tools look for closing tags in a component's text: none may stand in a string there (see the file).
  expect(svelte.match(/<\/style>/g)).toBeNull(); expect(svelte.match(/<\/script>/g)?.length).toBe(1);
  expect(solid).toContain('<le-pli'); // (JSX, not compiled)
  // Every framework is for whoever has it: none is installed with the package.
  for (const name of ['react', 'vue', 'svelte', 'solid-js', '@solidjs/web']) { expect(peerDependencies[name], name).toBeTruthy(); expect(peerDependenciesMeta[name].optional, name).toBe(true); }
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
