import { test, expect, type Page } from '@playwright/test';

// One set of tests for every framework's book: the same small application (stand/<framework>-app), made in the browser
// or rendered on a server and taken over, is to behave the same whatever it is written in.
export interface Handle { log: string[]; book: (HTMLElement & { page: number; pageCount: number; turning: boolean; next(): boolean }) | null; setPage(n: number): void; setWords(s: string): void; setCount(n: number): void; setTitle(s: string | undefined): void; setDisplay(s: string | undefined): void }
export interface Framework {
  /** The stand's page with the application, and the module that makes it there or takes the server's markup over. */
  page: string; module: string;
  /** The application as a server renders it, open at `start`; with what the framework wants in the page's head, if anything. */
  render(start: number): string | { body: string; head: string } | Promise<string | { body: string; head: string }>;
}

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
const handle = <T>(page: Page, f: (h: Handle, arg: never) => T, arg?: unknown): Promise<T> => page.evaluate(([f, arg]) => (new Function('h', 'a', `return (${f})(h, a)`))((window as unknown as { bookTest: Handle }).bookTest, arg) as T, [f.toString(), arg] as const);
const errors = (page: Page) => page.evaluate(() => (window as unknown as { errors: string[] }).errors);
const resting = (page: Page) => expect.poll(() => handle(page, h => h.book!.turning), { timeout: 8000 }).toBe(false);
let fw: Framework;
async function open(page: Page, query = '') { await page.goto(`${STAND}/${fw.page}${query}`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 }); }
/** The first page's box: closed, the book lies in the middle of 801 px. */
const first = (page: Page) => page.evaluate(() => { const r = document.querySelector('le-pli-page.leaf')!.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });

export function suite(framework: Framework): void {
  fw = framework;
test('made in the browser: a book of the framework\'s own pages, with its attributes and class', async ({ page }) => {
  await open(page);
  expect(await handle(page, h => [h.book!.localName, h.book!.pageCount, h.book!.page, h.book!.className, h.book!.getAttribute('aria-label'), h.book!.hasAttribute('cover-title')])).toEqual(['le-pli', 6, 0, 'book', 'A book', false]);
  expect(await first(page)).toEqual([200, 0, 400, 533]);
  // A book made in the browser has nothing of the server's start beside it.
  expect(await page.evaluate(() => document.querySelectorAll('#app > style, #app > script').length)).toBe(0);
  expect(await errors(page)).toEqual([]);
});

test('a finger turns the page: the functions are told, and the state follows', async ({ page }) => {
  await open(page);
  const [x, y, w, hgt] = await first(page);
  await page.mouse.move(x + w * 0.9, y + hgt * 0.6); await page.mouse.down();
  for (let i = 1; i <= 25; i++) { await page.mouse.move(x + w * (0.9 - 1.5 * i / 25), y + hgt * 0.6); await page.waitForTimeout(10); }
  await page.mouse.up(); await resting(page);
  expect(await handle(page, h => h.log)).toEqual(['start forward', 'end true', 'page 0>1 turn']);
  await expect(page.locator('#now')).toHaveText('open at 1');
  expect(await handle(page, h => h.book!.page)).toBe(1);
});

test('the application turns it: by its state, and by the book\'s own methods', async ({ page }) => {
  await open(page);
  await handle(page, h => h.setPage(4)); await page.waitForTimeout(200);
  expect(await handle(page, h => [h.book!.page, h.book!.turning])).toEqual([4, false]);
  expect(await handle(page, h => h.log.join())).toContain('0>4 set');
  expect(await handle(page, h => h.book!.next())).toBe(true); await resting(page);
  expect(await handle(page, h => h.book!.page)).toBe(5); await expect(page.locator('#now')).toHaveText('open at 5');
});

test('the application changes what is on a page, adds pages and takes them away: the book follows, the pages stay its own', async ({ page }) => {
  await open(page, '?start=1'); // pages 1 and 2 lie open
  const third = page.locator('le-pli-page.leaf').nth(2);
  await expect(third.locator('p')).toHaveText('first words');
  const node = await third.evaluateHandle(e => e);
  await handle(page, h => h.setWords('other words')); await expect(third.locator('p')).toHaveText('other words');
  await expect(third).toBeVisible();
  await handle(page, h => h.setCount(10)); await expect.poll(() => handle(page, h => h.book!.pageCount)).toBe(10);
  await handle(page, h => h.setCount(4)); await expect.poll(() => handle(page, h => h.book!.pageCount)).toBe(4);
  // The same element all along: nothing was made anew or moved.
  expect(await page.evaluate(n => n === document.querySelectorAll('le-pli-page.leaf')[2] && n.parentElement!.localName === 'le-pli', node)).toBe(true);
  expect(await errors(page)).toEqual([]);
});

test('a button on a page is the framework\'s as anywhere', async ({ page }) => {
  await open(page);
  await page.locator('le-pli-page.leaf').first().locator('button').click();
  expect(await handle(page, h => h.log)).toEqual(['click 0']);
});

test('a property set and taken away again (a cover from its title)', async ({ page }) => {
  await open(page);
  await handle(page, h => h.setTitle('A title')); await expect.poll(() => handle(page, h => h.book!.pageCount)).toBe(10);
  await handle(page, h => h.setTitle(undefined)); await expect.poll(() => handle(page, h => h.book!.pageCount)).toBe(6);
  expect(await errors(page)).toEqual([]);
});

test('a property the element has by the same name, set and taken away: the book is as it was', async ({ page }) => {
  await open(page);
  const display = () => handle(page, h => (h.book as unknown as { display: string }).display);
  expect(await display()).toBe('spread');
  await handle(page, h => h.setDisplay('single')); await expect.poll(display).toBe('single');
  await handle(page, h => h.setDisplay(undefined)); await expect.poll(display).toBe('spread');
  expect(await errors(page)).toEqual([]);
});

for (const start of [0, 3]) test(`rendered on a server (open at ${start}): in its place before the scripts, taken over without a word`, async ({ page }) => {
  const rendered = await fw.render(start), html = typeof rendered === 'string' ? rendered : rendered.body, head = typeof rendered === 'string' ? '' : rendered.head;
  expect(html).toMatch(new RegExp(`<le-pli [^>]*page="${start}"`)); expect(html).toContain('class="book"'); expect(html).toContain('le-pli:not(:defined)');
  // The page as a server sends it; the application's script comes when the test has looked (window.go).
  await page.route(`${STAND}/served.html*`, route => route.fulfill({ contentType: 'text/html', body:
    // (Vite's own client first, as its pages have it: what the stand's build defines comes with it.)
    `<!doctype html><meta charset=utf-8><title>served</title>${head}<script type=module src="/@vite/client"></script><style>html,body{margin:0;background:#fff} le-pli{width:801px} le-pli-page{background:#fbf6ea;font:17px/26px Georgia,serif;padding:30px} p{margin:0 0 13px}</style>`
    + `<div id=root>${html}</div><script>window.go = () => import('/${fw.module}')</script>` }));
  const boxes = () => page.evaluate(() => { const box = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }; const out: Record<string, number[]> = { book: box(document.querySelector('le-pli')!), now: box(document.getElementById('now')!) }; document.querySelectorAll('le-pli-page.leaf').forEach((p, i) => { if ((p as HTMLElement).offsetWidth) out[i] = box(p); }); return out; });
  await page.goto(`${STAND}/served.html?start=${start}`);
  await page.waitForFunction(() => document.querySelector('le-pli[data-le-pli-boot]'));
  expect(await page.evaluate(() => customElements.get('le-pli'))).toBeUndefined();
  const served = await page.evaluateHandle(() => [document.querySelector('le-pli'), document.querySelector('le-pli-page.leaf')]);
  const before = await boxes(), shot = await page.screenshot({ clip: { x: 0, y: 0, width: 801, height: 533 } });
  expect(before.book).toEqual([0, 0, 801, 533]); expect(Object.keys(before)).toEqual(start ? ['3', '4', 'book', 'now'] : ['0', 'book', 'now']);
  await page.evaluate(() => { void (window as unknown as { go(): Promise<unknown> }).go(); }); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
  const after = await boxes(); for (const [name, box] of Object.entries(before)) expect(after[name], name).toEqual(box);
  expect((await page.screenshot({ clip: { x: 0, y: 0, width: 801, height: 533 } })).equals(shot)).toBe(true);
  expect(await errors(page)).toEqual([]);
  // The very elements the server sent: nothing was made anew.
  expect(await page.evaluate(([book, leaf]) => book === document.querySelector('le-pli') && leaf === document.querySelector('le-pli-page.leaf') && book!.isConnected, served)).toBe(true);
  // … and it is alive.
  expect(await handle(page, h => [h.book!.pageCount, h.book!.page])).toEqual([6, start]);
  await handle(page, h => h.setPage(5)); await expect(page.locator('#now')).toHaveText('open at 5'); expect(await handle(page, h => h.book!.page)).toBe(5);
});
}
