import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PACKAGE = resolve(import.meta.dirname, '../../packages/le-pli');

test('the text of the start script is that of its function (npm run boot -w le-pli)', () => {
  const made = execFileSync('node', ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', `import { text } from './scripts/make-boot.mjs'; process.stdout.write(text)`], { cwd: PACKAGE, encoding: 'utf8' });
  expect(readFileSync(resolve(PACKAGE, 'src/element/boot-text.ts'), 'utf8')).toBe(made);
});

test('the script stands alone: run as text, in a page that knows nothing of the library', async ({ page }) => {
  const { bootScript, BOOT_CSS } = await import('../../packages/le-pli/src/boot');
  await page.setContent(`<style>${BOOT_CSS} html,body{margin:0} le-pli{width:801px}</style><le-pli>${'<le-pli-page>words</le-pli-page>'.repeat(6)}</le-pli><script>${bootScript()}</script>`);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  const seen = await page.evaluate(() => { const book = document.querySelector('le-pli') as HTMLElement, first = book.children[0].getBoundingClientRect(), second = (book.children[1] as HTMLElement).offsetWidth; return [book.offsetHeight, first.left, first.width, first.height, second]; });
  // 801 wide: pages of 400 by 533, the closed book in the middle.
  expect(seen).toEqual([533, 200, 400, 533, 0]); expect(errors).toEqual([]);
});
