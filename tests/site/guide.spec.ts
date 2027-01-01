import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SITE } from '../helpers/site';

const PAGES = ['', 'book/', 'ebooks/', 'react/', 'vue/', 'svelte/', 'solid/', 'angular/'];
const open = (page: Page, slug = '', prefix = '') => page.goto(`${SITE}${prefix}/guide/${slug}`);
const article = (page: Page) => page.locator('[data-guide-article]');
const nav = (page: Page) => page.locator('[data-guide-nav]');

test('the guide begins with the install command and a first book', async ({ page }) => {
  await open(page);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(article(page)).toContainText('npm i le-pli');
  await expect(article(page)).toContainText(`import 'le-pli/define';`);
  await expect(article(page)).toContainText('<le-pli-page>');
});

test('the header marks the guide as the place you are in', async ({ page }) => {
  await open(page, 'react/');
  await expect(page.locator('header a[data-nav][aria-current="page"]')).toHaveText('Guide');
});

test('the guide lists its pages, and marks the one that is open', async ({ page }) => {
  await open(page, 'react/');
  const links = await nav(page).locator('a').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  expect(links).toEqual(['/guide/', '/guide/book/', '/guide/ebooks/', '/guide/react/', '/guide/vue/', '/guide/svelte/', '/guide/solid/', '/guide/angular/']);
  await expect(nav(page).locator('a[aria-current="page"]')).toHaveAttribute('href', '/guide/react/');
});

test('every framework has its page: nothing in the guide is still to come', async ({ page }) => {
  await open(page);
  await expect(nav(page).locator('[data-soon]')).toHaveCount(0);
  await expect(article(page)).not.toContainText('on the way');
});

test('the Vue page is about le-pli/vue', async ({ page }) => {
  await open(page, 'vue/');
  for (const text of [`from 'le-pli/vue'`, '<template>', 'v-model:page', '@page-change', 'book.value.next()']) await expect(article(page)).toContainText(text);
});

test('the Svelte page is about le-pli/svelte', async ({ page }) => {
  await open(page, 'svelte/');
  for (const text of [`from 'le-pli/svelte'`, 'bind:page', 'bind:element={book}', 'onpagechange', '$state']) await expect(article(page)).toContainText(text);
});

test('the Solid page is about le-pli/solid', async ({ page }) => {
  await open(page, 'solid/');
  for (const text of [`from 'le-pli/solid'`, 'createSignal', 'page={page()}', 'onPageChange', 'ref={']) await expect(article(page)).toContainText(text);
});

test('the React page is about le-pli/react', async ({ page }) => {
  await open(page, 'react/');
  for (const text of [`from 'le-pli/react'`, '<LePli', '<LePliPage', 'onPageChange', 'goToPage']) await expect(article(page)).toContainText(text);
});

test('the Angular page uses the element as it is', async ({ page }) => {
  await open(page, 'angular/');
  for (const text of [`import 'le-pli/define';`, 'CUSTOM_ELEMENTS_SCHEMA', '(pagechange)', '<le-pli-page>']) await expect(article(page)).toContainText(text);
});

test('the page about the book names its settings as the element has them', async ({ page }) => {
  await open(page, 'book/');
  // Every attribute the guide shows in a code sample is one the element observes.
  await page.evaluate((path) => import(path).then((m) => m.loadLibrary()), '/src/lib/live-book.ts');
  const unknown = await page.evaluate(() => {
    const observed = new Set((customElements.get('le-pli') as any).observedAttributes as string[]);
    const own = new Set(['class', 'id', 'style', 'hidden']);
    const seen = new Set<string>();
    for (const pre of document.querySelectorAll('[data-guide-article] pre')) {
      for (const tag of pre.textContent!.matchAll(/<le-pli\s([^>]*)>/g)) {
        for (const a of tag[1].replace(/"[^"]*"/g, '').matchAll(/[a-z-]+/g)) seen.add(a[0]); // (names only: not what is inside the quotes)
      }
    }
    return [...seen].filter((a) => !observed.has(a) && !own.has(a));
  });
  expect(unknown).toEqual([]);
  for (const text of ['display="single"', 'paper=', 'cover-title', 'page-numbers', 'interaction="select"', 'scroll-through', 'pagechange', 'le-pli/autoplay']) {
    await expect(article(page)).toContainText(text);
  }
});

test('the guide is there in Russian, with the same code', async ({ page }) => {
  await open(page, '', '/ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toContainText(/[а-я]/i);
  await expect(article(page)).toContainText('npm i le-pli');
  const links = await nav(page).locator('a').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  expect(links).toEqual(['/ru/guide/', '/ru/guide/book/', '/ru/guide/ebooks/', '/ru/guide/react/', '/ru/guide/vue/', '/ru/guide/svelte/', '/ru/guide/solid/', '/ru/guide/angular/']);
});

test('the same samples are shown in both languages', async ({ page }) => {
  for (const slug of PAGES) {
    const code = async (prefix: string) => {
      await open(page, slug, prefix);
      // (comments inside a sample may be translated: compare what runs)
      return article(page).locator('pre').evaluateAll((els) => els.map((e) => e.textContent!.split('\n').filter((l) => !/^\s*(\/\/|<!--|\/\*)/.test(l)).join('\n')));
    };
    const en = await code(''), ru = await code('/ru');
    expect(en.length, slug).toBeGreaterThan(0);
    expect(ru, slug).toEqual(en);
  }
});

for (const slug of PAGES) {
  test(`guide/${slug}: one heading, and nothing wider than a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page, slug);
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Long lines of code scroll inside their own box.
    const spill = await article(page).locator('pre').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
    expect(spill).toBe(0);
  });
}

test('each guide page ends with where to go next', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-guide-next]')).toHaveAttribute('href', '/guide/book/');
  await open(page, 'book/');
  await expect(page.locator('[data-guide-next]')).toHaveAttribute('href', '/guide/ebooks/');
});

test('without a bundler: the address on the CDN names the version that is published', async ({ page }) => {
  const { version } = JSON.parse(readFileSync('packages/le-pli/package.json', 'utf8'));
  for (const prefix of ['', '/ru']) {
    await open(page, '', prefix);
    await expect(article(page)).toContainText(`<script type="module" src="https://cdn.jsdelivr.net/npm/le-pli@${version}/dist/define.js"></script>`);
  }
});

test('the e-books page is about le-pli-foliate: opening a book, its contents, the place kept', async ({ page }) => {
  await open(page, 'ebooks/');
  for (const text of ['npm i le-pli le-pli-foliate', `import { openBook } from 'le-pli-foliate';`, 'book.toc', 'book.goTo(', 'location.cfi', 'setStyles(', 'dispose()', 'EPUB', 'PDF']) await expect(article(page)).toContainText(text);
  // It says what is not there yet, and where a parser of one's own comes in.
  await expect(article(page).locator('a[href="/examples/parser/"]')).toHaveCount(1);
});

test('getting started points to the e-books page', async ({ page }) => {
  await open(page);
  await expect(article(page).locator('a[href="/guide/ebooks/"]')).toHaveCount(1);
});
