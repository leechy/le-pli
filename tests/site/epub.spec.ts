import { test, expect, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { SITE } from '../helpers/site';

const open = (page: Page) => page.goto(`${SITE}/examples/parser/`);
const book = (page: Page) => page.locator('[data-example-book] le-pli');
const count = (page: Page) => book(page).evaluate((el: any) => el.pageCount ?? 0);
/** The sample is open and has stopped being re-cut: the page count has held still for half a second. */
async function sampleReady(page: Page): Promise<void> {
  await expect(page.locator('[data-epub-status]')).toContainText(/\d+ pages/i, { timeout: 20000 });
  let last = -1;
  await expect.poll(async () => {
    const now = await count(page);
    const still = now === last;
    last = now;
    return still;
  }, { intervals: [500], timeout: 15000 }).toBe(true);
}
const give = (page: Page, name: string, buffer: Buffer) =>
  page.locator('[data-epub-file]').setInputFiles({ name, mimeType: 'application/epub+zip', buffer });

const makeZip = (files: Record<string, string>): Promise<Buffer> => {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

/** A minimal EPUB: each chapter is a list of XHTML body fragments. */
function makeEpub(o: { title: string; chapters: string[][] }): Promise<Buffer> {
  const files: Record<string, string> = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  };
  const ids = o.chapters.map((_, i) => `c${i + 1}`);
  files['OPS/book.opf'] = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${o.title}</dc:title></metadata><manifest>${ids.map((id) => `<item id="${id}" href="text/${id}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${ids.map((id) => `<itemref idref="${id}"/>`).join('')}</spine></package>`;
  o.chapters.forEach((parts, i) => {
    files[`OPS/text/${ids[i]}.xhtml`] = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>${parts.join('')}</body></html>`;
  });
  return makeZip(files);
}

test('the sample book becomes pages', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  expect(await count(page)).toBeGreaterThan(3);
});

test('the sample fills its pages: cut for the page size the library gives', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page);
  await sampleReady(page);
  const pages = page.locator('[data-example-book] le-pli-page');
  expect((await pages.first().evaluate((el) => el.clientWidth))).toBeGreaterThan(300);
  // Cut for this size, most pages are well filled: their text reaches past half of the page's height.
  const filled = await pages.evaluateAll((els) => els.filter((el) => {
    const last = el.lastElementChild as HTMLElement;
    return last.offsetTop + last.offsetHeight > el.clientHeight / 2;
  }).length);
  expect(filled).toBeGreaterThanOrEqual(Math.floor((await pages.count()) / 2));
  // And the measuring element has the page's own padding.
  const same = await page.evaluate(() => {
    const pad = (el: Element) => getComputedStyle(el).padding;
    return pad(document.querySelector('.measure')!) === pad(document.querySelector('[data-example-book] le-pli-page')!);
  });
  expect(same).toBe(true);
});

test('no page of the sample overflows', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  const over = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length);
  expect(over).toBe(0);
});

test("a visitor's own EPUB replaces the sample", async ({ page }) => {
  await open(page);
  await sampleReady(page);
  await give(page, 'mine.epub', await makeEpub({ title: 'Mine', chapters: [['<h1>Alpha</h1><p>First words.</p>'], ['<h2>Beta</h2><p>More words.</p>']] }));
  await expect(page.locator('[data-example-book]')).toContainText('First words.');
  await expect(page.locator('[data-example-book]')).toContainText('Beta');
  await expect(page.locator('[data-epub-status]')).toContainText('Mine');
});

test('markup and scripts in an EPUB never reach the page', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  await page.evaluate(() => { (window as any).pwned = false; });
  await give(page, 'bad.epub', await makeEpub({ title: '<img src="x" onerror="window.pwned=true"/>Bad', chapters: [[
    '<h1 onclick="window.pwned=true">Title<img src="x" onerror="window.pwned=true"/></h1>',
    '<p>Safe text<script>window.pwned=true</script> <a href="javascript:window.pwned=true">link</a></p>',
  ]] }));
  await expect(page.locator('[data-example-book]')).toContainText('Safe text');
  const pages = page.locator('[data-example-book] le-pli-page');
  expect(await pages.locator('script, img, a, [onclick], [onerror]').count()).toBe(0);
  expect(await page.locator('[data-epub-status]').locator('img, script').count()).toBe(0);
  await expect(page.locator('[data-example-book]')).not.toContainText('pwned');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).pwned)).toBe(false);
});

const bad: [string, () => Promise<Buffer>, RegExp][] = [
  ['not a zip', async () => Buffer.from('hello'), /not an EPUB/i],
  ['a zip with no container', () => makeZip({ 'a.txt': 'x' }), /not an EPUB/i],
  ['an EPUB with no text', () => makeEpub({ title: 'Empty', chapters: [['<div/>']] }), /no text/i],
  ['an EPUB whose package file is broken XML', () => makeEpub({ title: '<b unclosed', chapters: [['<p>x</p>']] }), /not an EPUB/i],
];
for (const [name, make, words] of bad) {
  test(`${name}: says so and keeps the sample`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await sampleReady(page);
    const before = await count(page);
    await give(page, 'x.epub', await make());
    await expect(page.locator('[data-epub-status]')).toContainText(words);
    expect(await count(page)).toBe(before);
    expect(errors).toEqual([]);
  });
}

test('a file over 20 MB is refused before it is read', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  await give(page, 'big.epub', Buffer.alloc(21 * 1024 * 1024));
  await expect(page.locator('[data-epub-status]')).toContainText(/too large/i);
});

test('a paragraph taller than a page gets a page of its own', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  await give(page, 'long.epub', await makeEpub({ title: 'Long', chapters: [['<p>Short.</p><p>' + 'word '.repeat(3000) + '</p><p>After.</p>']] }));
  await expect(page.locator('[data-example-book]')).toContainText('After.');
  const texts = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) => els.map((e) => e.textContent!.trim().slice(0, 6)));
  expect(texts).toEqual(['Short.', 'word w', 'After.']);
});

test('the shown source has the three calls', async ({ page }) => {
  await open(page);
  const shown = await page.locator('[data-source] pre').innerText();
  expect(shown).toContain('readEpub');
  expect(shown).toContain('paginate');
  expect(shown).toContain('renderPage');
});

test('the file never leaves the browser', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET') sent.push(`${r.method()} ${r.url()}`); });
  await open(page);
  await sampleReady(page);
  await give(page, 'mine.epub', await makeEpub({ title: 'Mine', chapters: [['<p>Private words.</p>']] }));
  await expect(page.locator('[data-example-book]')).toContainText('Private words.');
  expect(sent).toEqual([]);
});

test('a narrower window cuts the book again, and still nothing overflows', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page);
  await sampleReady(page);
  const wide = await count(page);
  await page.setViewportSize({ width: 700, height: 900 });
  await expect.poll(() => count(page), { timeout: 10000 }).toBeGreaterThan(wide);
  const over = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length);
  expect(over).toBe(0);
});

// ---- from the whole-branch review ----

test('a book longer than the reader takes says it shows only the beginning', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  const many = Array.from({ length: 4100 }, (_, i) => `<p>Paragraph ${i}.</p>`).join('');
  await give(page, 'long.epub', await makeEpub({ title: 'Endless', chapters: [[many]] }));
  await expect(page.locator('[data-epub-status]')).toContainText(/beginning/i, { timeout: 30000 });
  await expect(page.locator('[data-epub-status]')).toContainText('Endless');
});

test('a small file that unpacks into a huge one is refused, and the sample stays', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await sampleReady(page);
  const before = await count(page);
  // About 12 million characters, a few kilobytes zipped.
  const bomb = await makeEpub({ title: 'Bomb', chapters: [['<p>' + 'a '.repeat(6_000_000) + '</p>']] });
  expect(bomb.length).toBeLessThan(200_000);
  await give(page, 'bomb.epub', bomb);
  await expect(page.locator('[data-epub-status]')).toContainText(/too large/i, { timeout: 30000 });
  expect(await count(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('a file with hundreds of spine items is cut short, not ground through', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  const chapters = Array.from({ length: 700 }, (_, i) => [`<p>Item ${i}.</p>`]);
  await give(page, 'spine.epub', await makeEpub({ title: 'Spine', chapters }));
  await expect(page.locator('[data-epub-status]')).toContainText(/beginning/i, { timeout: 30000 });
  await expect(page.locator('[data-example-book]')).not.toContainText('Item 650.');
});

test('one enormous paragraph is shortened', async ({ page }) => {
  await open(page);
  await sampleReady(page);
  await give(page, 'para.epub', await makeEpub({ title: 'Para', chapters: [['<p>' + 'word '.repeat(10_000) + '</p>']] }));
  await expect(page.locator('[data-epub-status]')).toContainText('Para');
  const longest = await page.locator('[data-example-book] le-pli-page p').evaluateAll((els) => Math.max(...els.map((e) => e.textContent!.length)));
  expect(longest).toBeLessThanOrEqual(20_001);
});

test('the shown source is the real script, markup and styles of the example', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  await open(page);
  const shown = (await page.locator('[data-source] pre').innerText()).replace(/\s+/g, ' ');
  const flat = (file: string) => readFileSync(`site/src/examples/parser/${file}`, 'utf8').trim().replace(/\s+/g, ' ');
  expect(shown).toContain(flat('book.css'));
  expect(shown).toContain(flat('book.html'));
  expect(shown).toContain(flat('script.txt'));
  // It cuts again when a page changes size, as the page itself does, and says where the two modules are.
  expect(shown).toContain('ResizeObserver');
  expect(shown).toContain('site/src/lib/epub.ts');
});
