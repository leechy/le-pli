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
