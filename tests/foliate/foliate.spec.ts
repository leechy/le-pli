import { test, expect, type Page } from '@playwright/test';
import type { OpenOptions } from 'le-pli-foliate';
import { diffRatio } from '../helpers/diff';
import { SAMPLE, book, chapter, paragraphs } from './books';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
// <le-pli> is 800×534 at the top-left corner: a spread of two 400×533 pages.
const plain = (s: string): string => s.replace(/<[^>]*>/g, '').replace(/\s+/g, '');

async function start(page: Page, query = ''): Promise<string[]> {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${STAND}/epub-test.html${query}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return errors;
}
const show = (page: Page, base64: string, options: OpenOptions = {}) => page.evaluate(([b, o]) => window.epubTest.show(b, o as object), [base64, options as object] as const);
const at = (page: Page): Promise<number> => page.evaluate(() => window.epubTest.el.page);
const seen = (page: Page, n: number): Promise<string> => page.evaluate(k => window.epubTest.seen(k), n);
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.epubTest.el.turning), { timeout: 8000 }).toBe(false);
const place = (page: Page) => page.evaluate(() => window.epubTest.open!.location!);
/** The text of every page, one after another: each is asked for as a reader would come to it. */
async function read(page: Page): Promise<string[]> {
  const count = await page.evaluate(() => window.epubTest.el.pageCount), out: string[] = [];
  for (let n = 0; n < count; n++) {
    await page.evaluate(k => { window.epubTest.el.page = k; }, n);
    await expect.poll(() => page.evaluate(k => !!document.querySelectorAll('le-pli-page')[k].firstElementChild, n)).toBe(true);
    out.push(plain(await seen(page, n)));
  }
  return out;
}

test('the pages hold the text of the book, every letter once', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await start(page), chapters = [chapter(1, 14), chapter(2, 3), chapter(3, 9)];
  await show(page, book({ title: 'Whole', chapters, files: { 'style.css': 'p{margin:0;text-align:justify;text-indent:1em;hyphens:auto} em{font-style:italic}' } }));
  const pages = await read(page);
  expect(pages.length).toBeGreaterThan(8);
  expect(pages.every(p => p.length > 0)).toBe(true);
  expect(pages.join('')).toBe(chapters.map(c => plain(c.body)).join(''));
  // A chapter begins on a page of its own.
  for (const n of [1, 2, 3]) expect(pages.filter(p => p.startsWith(`Chapter${n}`)).length).toBe(1);
  expect(errors).toEqual([]);
});

test('a finger turns from one section into the next, and back', async ({ page }) => {
  await start(page);
  await show(page, book({ title: 'Turn', chapters: [chapter(1, 1), chapter(2, 1), chapter(3, 1), chapter(4, 1)] }));
  const drag = async (from: number, to: number) => { await page.mouse.move(from, 300); await page.mouse.down(); for (let i = 1; i <= 25; i++) { await page.waitForTimeout(8); await page.mouse.move(from + ((to - from) * i) / 25, 300); } await page.mouse.up(); await settled(page); };
  expect((await place(page)).index).toBe(0);
  await drag(760, 120);
  expect(await at(page)).toBe(1); expect(await place(page)).toMatchObject({ index: 1, pageInSection: 0, complete: true, tocItem: { label: 'Chapter 2' } });
  expect(await seen(page, 2)).toContain('Chapter 3');
  await drag(40, 700); expect(await at(page)).toBe(0);
  await page.evaluate(() => { window.epubTest.el.next(); }); await settled(page);
  await page.evaluate(() => { window.epubTest.el.next(); }); await settled(page);
  expect((await place(page)).index).toBe(3);
});

test('the contents, links and CFIs lead to their pages', async ({ page }) => {
  const errors = await start(page);
  const chapters = [
    { ...chapter(1, 12), sub: [['p1-9', 'Far into it']] as [string, string][] }, chapter(2, 30),
    { id: 'c3', title: 'Chapter 3', body: '<h1>Chapter 3</h1><p><a id="there" href="c2.xhtml#p2-20">there</a> <a id="out" href="https://example.com/x">out</a></p>' }];
  await show(page, book({ title: 'Links', chapters }));
  const go = (target: string) => page.evaluate(t => window.epubTest.open!.goTo(t), target);
  const open = async () => { const n = await at(page); return (await seen(page, n)) + await seen(page, n + 1).catch(() => ''); };
  const toc = await page.evaluate(() => window.epubTest.open!.toc.map(i => [i.label, i.href, i.subitems?.[0]?.href]));
  expect(toc.map(t => t[0])).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3']);
  expect(await go(toc[0][2]!)).toBe(true); await settled(page);
  expect(plain(await open())).toContain('1.9.0'); expect((await place(page)).tocItem!.label).toBe('Far into it');
  expect(await go(toc[2][1]!)).toBe(true); await settled(page);
  expect((await place(page)).index === 2 || (await open()).includes('Chapter 3')).toBe(true);
  // A real click on the link on the page.
  const spot = (id: string) => page.evaluate(i => { for (const p of document.querySelectorAll('le-pli-page')) { const a = p.firstElementChild?.shadowRoot?.getElementById(i); if (a) { const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; } } return null; }, id);
  const opened = page.waitForEvent('popup').then(p => p.url()).catch(() => '');
  await page.context().route('https://example.com/**', r => r.fulfill({ body: 'out' }));
  let s = (await spot('out'))!; await page.mouse.click(s.x, s.y); expect(await opened).toBe('https://example.com/x');
  s = (await spot('there'))!; await page.mouse.click(s.x, s.y); await expect.poll(async () => (await place(page)).index).toBe(1); await settled(page);
  expect(plain(await open())).toContain('2.20.0');
  // The place, written down, leads back to the same page.
  const { cfi, page: there } = await place(page);
  await go(toc[0][1]!); await settled(page); expect(await at(page)).toBeLessThan(there);
  expect(await go(cfi)).toBe(true); await settled(page); expect(await at(page)).toBe(there);
  expect(await go('nowhere.xhtml')).toBe(false);
  expect(errors).toEqual([]);
});

test('another size of type or page keeps the reader at the same words', async ({ page }) => {
  const errors = await start(page);
  await show(page, book({ title: 'Place', chapters: [chapter(1, 20), chapter(2, 30), chapter(3, 10)] }));
  await page.evaluate(() => window.epubTest.open!.goTo({ index: 1, fraction: 0.5 })); await settled(page);
  const before = await place(page), first = plain(await seen(page, before.page)).slice(0, 30), pages = before.pageCount;
  const both = async () => { const n = await at(page); return plain(await seen(page, n)) + plain(await seen(page, n + 1)); };
  await page.evaluate(() => window.epubTest.open!.setStyles('html{font-size:150% !important}'));
  expect(await both()).toContain(first);
  await page.evaluate(() => window.epubTest.open!.complete);
  expect(await page.evaluate(() => window.epubTest.el.pageCount)).toBeGreaterThan(pages * 1.5);
  expect(await both()).toContain(first);
  await page.evaluate(() => { window.epubTest.el.style.width = '600px'; window.epubTest.el.style.height = '400px'; });
  await expect.poll(async () => (await both()).includes(first), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(600);
  await page.evaluate(() => { const { el, open } = window.epubTest; el.style.width = '800px'; el.style.height = '534px'; return open!.setStyles(''); });
  await page.waitForTimeout(600); await page.evaluate(() => window.epubTest.open!.complete);
  // Back at the size it was: the very same page, however many times it was set in between.
  expect((await place(page)).page).toBe(before.page); expect(await page.evaluate(() => window.epubTest.el.pageCount)).toBe(pages);
  expect(errors).toEqual([]);
});

test('a hostile book runs nothing, loads nothing and changes nothing outside its pages', async ({ page }) => {
  const errors = await start(page), asked: string[] = [];
  page.on('request', r => { if (!/^(blob|data):/.test(r.url())) asked.push(r.url()); });
  await page.evaluate(() => {
    Object.assign(window, { pwned: 0 });
    customElements.define('site-widget', class extends HTMLElement { constructor() { super(); (window as unknown as { pwned: number }).pwned++; } });
  });
  const x = 'top.pwned=1;parent.pwned=1;window.pwned=1';
  const xhtml = { id: 'a', title: 'A', head: `<script>${x}</script><script src="evil.js"></script><meta http-equiv="refresh" content="0;url=https://evil.test/"/><base href="https://evil.test/"/><link rel="stylesheet" href="https://evil.test/a.css"/><style>@import "https://evil.test/b.css"; :host{position:fixed!important;inset:0!important} body{background:url(https://evil.test/c.png)} p{color:rgb(1,2,3)} #site{display:none} .x{position:fixed;inset:0;background:red}</style>`,
    body: `<p onclick="${x}" id="click" style="background:u\\72l(https://evil.test/d.png)">click me</p><img src="missing.png" onerror="${x}"/><img src="https://evil.test/e.png" onload="${x}" srcset="https://evil.test/f.png 2x"/><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="${x}"><script>${x}</script><a xlink:href="javascript:${x}" id="svg"><animate attributeName="href" values="javascript:${x}"/><text y="20">svg</text></a></svg><iframe srcdoc="&lt;script&gt;top.pwned=1&lt;/script&gt;"></iframe><object data="evil.xhtml" type="application/xhtml+xml"></object><embed src="evil.xhtml"/><p><a href="javascript:${x}" id="js">js</a> <a href=" java&#9;script:${x}" id="js2">js2</a> <a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;" id="data">data</a></p><site-widget>custom</site-widget><form action="https://evil.test/post" id="form"><button id="send">send</button></form><details open="" ontoggle="${x}"><summary>s</summary></details><video autoplay="" onplay="${x}" src="https://evil.test/v.mp4"></video><div class="x">everywhere</div>` };
  // Not XML at all: read as HTML, where other tricks live.
  const html = { id: 'b', title: 'B', raw: `<html><body><p>broken <b>html<script>${x}</script><img src=x onerror="${x}"><math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=${x}&gt;"></table></mtext></math><noscript><p title="</noscript><img src=x onerror=${x}>"></noscript><template><img src=x onerror="${x}"></template><o:p>odd</o:p><p "bad=1 @click="${x}">end</p>` };
  const svg = { id: 'c', title: 'C', raw: `<?xml-stylesheet href="https://evil.test/g.css"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="${x}"><script>${x}</script><text y="9">d</text></svg>` };
  await show(page, book({ title: 'Evil', chapters: [xhtml, html, svg], files: { 'evil.js': x, 'evil.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><script>${x}</script></html>` } }));
  for (const id of ['click', 'js', 'js2', 'data', 'svg', 'send']) {
    await page.evaluate(i => { for (const p of document.querySelectorAll('le-pli-page')) p.firstElementChild?.shadowRoot?.getElementById(i)?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true })); }, id);
  }
  const copy = await page.evaluate(() => [...document.querySelectorAll('le-pli-page')].map(p => p.firstElementChild?.shadowRoot?.innerHTML ?? '').join('\n'));
  expect(copy).toContain('click me'); expect(copy).toContain('broken'); expect(copy).toContain('odd');
  expect(copy).not.toMatch(/<script|<iframe|<object|<embed|<form|<base|<template|site-widget|javascript|evil\.test/i);
  expect(copy.replace(/="[^"]*"/g, '=""')).not.toMatch(/\son\w+=/i);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => { const host = document.querySelector('le-pli-page')!.firstElementChild!, r = host.getBoundingClientRect(), site = getComputedStyle(document.getElementById('site')!); return { pwned: (window as unknown as { pwned: number }).pwned, width: r.width, position: getComputedStyle(host).position, site: site.display, color: site.color, href: location.pathname }; });
  expect(after).toEqual({ pwned: 0, width: 400, position: 'relative', site: 'block', color: 'rgb(255, 0, 255)', href: '/epub-test.html' });
  expect(asked.filter(u => !u.startsWith(STAND) || /missing|evil|\/x$|\/1$/.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('the site and the book keep their styles to themselves', async ({ page }) => {
  await start(page);
  await show(page, book({ title: 'Styles', chapters: [{ id: 'a', title: 'A', body: '<p class="x">Its own words.</p><h1>Head</h1>' }], files: { 'style.css': ':root{font-size:20px} .x{color:rgb(0,0,200);font-size:1.5rem} *{text-decoration:underline}' } }));
  const got = await page.evaluate(() => { const root = document.querySelector('le-pli-page')!.firstElementChild!.shadowRoot!, p = getComputedStyle(root.querySelector('p')!), site = getComputedStyle(document.getElementById('site')!); return [p.color, p.fontSize, p.letterSpacing, site.color, site.fontSize, site.textDecorationLine]; });
  expect(got).toEqual(['rgb(0, 0, 200)', '30px', 'normal', 'rgb(255, 0, 255)', '33px', 'none']);
});

for (const [capture, limit] of [['', 0.002], ['?capture=fo', 0.03]] as const) test(`the picture of a page is the page (${capture ? 'foreignObject' : 'as the browser has it'})`, async ({ page }) => {
  await start(page, capture);
  await show(page, SAMPLE());
  await page.evaluate(() => window.epubTest.open!.goTo('OEBPS/leaf.xhtml#picture')); await settled(page);
  await page.waitForTimeout(1200);
  const clip = { x: 0, y: 0, width: 800, height: 533 }, real = await page.screenshot({ clip });
  // The pages themselves out of sight: what is left is the canvas.
  await page.evaluate(() => { window.epubTest.el.shadowRoot!.querySelector<HTMLElement>('.pages')!.style.opacity = '0'; });
  await page.waitForTimeout(100);
  const drawn = await page.screenshot({ clip });
  expect(diffRatio(drawn, real)).toBeLessThan(limit);
  await page.evaluate(() => { window.epubTest.el.shadowRoot!.querySelector('canvas')!.style.opacity = '0'; });
  expect(diffRatio(await page.screenshot({ clip }), real)).toBeGreaterThan(0.05); // (the test itself sees a page that is not there)
});

test('only the pages near the reader have anything in them', async ({ page }) => {
  await start(page);
  const { pages } = await show(page, book({ title: 'Long', chapters: Array.from({ length: 6 }, (_, i) => chapter(i + 1, 25)) }));
  expect(pages).toBeGreaterThan(60);
  const full = () => page.evaluate(() => [...document.querySelectorAll('le-pli-page')].flatMap((p, i) => (p.firstElementChild ? [i] : [])));
  expect((await full()).length).toBeLessThanOrEqual(8);
  await page.evaluate(() => window.epubTest.open!.goTo({ index: 4 })); await settled(page);
  const n = await at(page);
  await expect.poll(async () => (await full()).every(i => Math.abs(i - n) <= 7)).toBe(true);
  expect(plain(await seen(page, n) + await seen(page, n + 1))).toContain('5.0.0');
});

test('text on an open page is selected with a mouse', async ({ page, browserName }) => {
  await start(page, '?interaction=select');
  await show(page, book({ title: 'Select', chapters: [chapter(1, 3)] }));
  const box = await page.evaluate(() => { const p = document.querySelector('le-pli-page')!.firstElementChild!.shadowRoot!.querySelector('p')!, r = document.createRange(); r.selectNodeContents(p); const q = r.getClientRects()[0]; return { x: q.x, y: q.y + q.height / 2, w: q.width }; });
  await page.mouse.move(box.x + 2, box.y); await page.mouse.down(); await page.mouse.move(box.x + box.w / 2, box.y, { steps: 8 }); await page.mouse.move(box.x + box.w - 4, box.y, { steps: 8 }); await page.mouse.up();
  expect(await at(page)).toBe(0); expect(await page.evaluate(() => window.epubTest.log)).toEqual([]);
  const text = await page.evaluate(() => { const root = document.querySelector('le-pli-page')!.firstElementChild!.shadowRoot as ShadowRoot & { getSelection?(): Selection }; return String(root.getSelection?.() ?? '') || String(getSelection()); });
  test.info().annotations.push({ type: browserName, description: text });
  expect(plain(text)).toContain('1.0.0leaf'.slice(0, 5));
});

test('notes outside the run of pages, chapters of nothing and one page shown', async ({ page }) => {
  await start(page, '?single');
  const chapters = [chapter(1, 1), { id: 'empty', title: 'Empty', body: '' }, { ...chapter(2, 1), linear: 'no' }, chapter(3, 1)];
  await show(page, book({ title: 'Odd', chapters }));
  const text = (await read(page)).join('|');
  expect(text).toContain('Chapter1'); expect(text).toContain('Chapter3'); expect(text).not.toContain('Chapter2'); expect(text).not.toContain('||');
  expect(await page.evaluate(() => window.epubTest.open!.goTo('OEBPS/c2.xhtml'))).toBe(false);
  expect(await page.evaluate(() => window.epubTest.open!.goTo('OEBPS/empty.xhtml'))).toBe(true); await settled(page);
  expect(await seen(page, await at(page))).toContain('Chapter 3');
});

test('a book of fixed pages: each as it was drawn, on its side of the spread', async ({ page }) => {
  await start(page);
  const fixed = (n: number, properties?: string) => ({ id: `f${n}`, title: `F${n}`, properties, head: '<meta name="viewport" content="width=600, height=800"/><style>body{margin:0;background:#dfe} div{position:absolute;left:300px;top:400px;font:40px/40px serif}</style>', body: `<div>Page ${n}</div>` });
  await show(page, book({ title: 'Fixed', metadata: '<meta property="rendition:layout">pre-paginated</meta>', chapters: [fixed(1, 'rendition:page-spread-left'), fixed(2, 'rendition:page-spread-right'), fixed(3)] }));
  // The first is to lie on the left: an empty page goes before it.
  expect(await page.evaluate(() => window.epubTest.el.pageCount)).toBe(4);
  await page.evaluate(() => window.epubTest.open!.goTo({ index: 0 })); await settled(page);
  expect(await at(page)).toBe(1); expect(await seen(page, 1)).toContain('Page 1'); expect(await seen(page, 2)).toContain('Page 2');
  const div = await page.evaluate(() => { const r = document.querySelectorAll('le-pli-page')[1].firstElementChild!.shadowRoot!.querySelector('body div')!.getBoundingClientRect(); return [r.left, r.top]; });
  expect(div[0]).toBeCloseTo(200, 0); expect(div[1]).toBeCloseTo(266.5, 0);
});

test('a book between the covers the site made, and gone without a trace', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { const { el } = window.epubTest; el.innerHTML = '<le-pli-page paper="hard" id="front">Front</le-pli-page><le-pli-page paper="hard" id="back">Back</le-pli-page>'; });
  await page.evaluate(b => { const a = window.epubTest; return a.show(b, { before: document.getElementById('back') }); }, book({ title: 'Bound', chapters: [chapter(1, 4), chapter(2, 4)] }));
  const ids = await page.evaluate(() => [...window.epubTest.el.children].map(c => c.id)); expect(ids[0]).toBe('front'); expect(ids.at(-1)).toBe('back'); expect(ids.length).toBeGreaterThan(5);
  expect(await page.evaluate(() => window.epubTest.open!.location)).toBeNull(); // the cover is not the book's
  await page.evaluate(() => window.epubTest.open!.goTo({ index: 1 })); await settled(page); expect((await place(page)).pageInSection).toBeLessThan(2);
  await page.evaluate(() => { window.epubTest.open!.dispose(); }); await page.waitForTimeout(100);
  expect(await page.evaluate(() => ({ pages: window.epubTest.el.pageCount, frames: document.querySelectorAll('iframe, foliate-paginator').length, sheets: document.adoptedStyleSheets.length }))).toEqual({ pages: 2, frames: 0, sheets: 0 });
});

test('the paragraphs of the tests are all different', () => { const all = [...paragraphs(1, 20), ...paragraphs(2, 20)]; expect(new Set(all).size).toBe(all.length); });
