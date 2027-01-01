import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
// <le-pli> is 800×534 at the top-left corner: a spread of two 400×533 pages, the spine at x = 400.
const SPINE = { x: 400, y: 0 }, PAGE = { width: 400, height: 533 };
type El = HTMLElement & Record<string, unknown> & { next(): boolean; prev(): boolean; goToPage(page: number, options?: object): boolean };
declare global { interface Window { elTest: { el: El; log: string[]; children(): string[]; before: string[]; addPages(): void; underPoint(x: number, y: number): string; clicks: string[] } } }

async function open(page: Page, query = '') {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${STAND}/element-test.html${query}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return errors;
}
/** A finger dragged across, at a human pace; `release: false` keeps it down. */
async function drag(page: Page, from: number, to: number, o: { y?: number; release?: boolean } = {}) {
  const y = SPINE.y + (o.y ?? 0.6) * PAGE.height;
  await page.mouse.move(SPINE.x + from * PAGE.width, y); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(SPINE.x + (from + ((to - from) * i) / 30) * PAGE.width, y); }
  if (o.release !== false) await page.mouse.up();
}
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.elTest.el.turning), { timeout: 8000 }).toBe(false);
const log = (page: Page) => page.evaluate(() => window.elTest.log);
async function pixel(page: Page, x: number, y: number): Promise<string> {
  const png = PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } }));
  return '#' + [0, 1, 2].map(i => png.data[i].toString(16).padStart(2, '0')).join('');
}

test('six pages, a drag turns forward and fires the events in order', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => window.elTest.el.pageCount)).toBe(6);
  await expect.poll(() => pixel(page, SPINE.x + 200, 260)).toBe('#ff0000'); // the first textures may take a moment
  await drag(page, 0.9, -0.7); await settled(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(await log(page)).toEqual([
    'turnstart {"direction":"forward","leaf":0}', 'turnend {"direction":"forward","leaf":0,"turned":true}', 'pagechange {"page":1,"previous":0,"reason":"turn"}',
  ]);
  expect(await pixel(page, SPINE.x + 200, 260)).toBe('#0000ff');
  expect(errors).toEqual([]);
});

test('setting page jumps and fires pagechange reason set', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.elTest.el.page = 4; });
  expect(await log(page)).toEqual(['pagechange {"page":4,"previous":0,"reason":"set"}']);
  await page.evaluate(() => window.elTest.el.setAttribute('page', '2'));
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(2);
});

test('display single shows one page', async ({ page }) => {
  await open(page, '?single');
  expect(await page.evaluate(() => window.elTest.el.display)).toBe('single');
  // Single: the page fills the height, its left edge is the spine.
  await page.evaluate(() => { window.elTest.el.style.width = '400px'; });
  await page.waitForTimeout(100);
  const right = await page.evaluate(() => [...document.querySelectorAll('le-pli-page:state(right)')].map(p => [...p.parentNode!.children].indexOf(p)));
  expect(right).toEqual([0]);
  await page.mouse.move(360, 300); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(360 - i * 20, 300); }
  await page.mouse.up(); await settled(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});

test('properties set before define survive the upgrade', async ({ page }) => {
  await open(page, '?page=3');
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(3);
  expect(await page.evaluate(() => Object.prototype.hasOwnProperty.call(window.elTest.el, 'page'))).toBe(false);
  await expect.poll(() => pixel(page, SPINE.x - 200, 260)).toBe('#ffff00'); // spread 2: pages 3 and 4
});

test('detached and attached again it still turns', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(async () => { const el = window.elTest.el, at = el.parentNode!; el.remove(); await new Promise(r => setTimeout(r, 50)); at.append(el); await new Promise(r => setTimeout(r, 300)); });
  await drag(page, 0.9, -0.7); await settled(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(errors).toEqual([]);
});

test('removing a page during a turn', async ({ page }) => {
  await open(page);
  await drag(page, 0.9, 0.3, { release: false });
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true);
  await page.evaluate(() => window.elTest.el.lastElementChild!.remove());
  await expect.poll(() => log(page)).toContain('turnend {"direction":"forward","leaf":0,"turned":false}');
  expect(await page.evaluate(() => window.elTest.el.pageCount)).toBe(5);
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(false);
});

test('a box with no size waits', async ({ page }) => {
  const errors = await open(page, '?hidden');
  await page.evaluate(() => { window.elTest.el.style.display = ''; });
  await expect.poll(() => pixel(page, SPINE.x + 200, 260), { timeout: 5000 }).toBe('#ff0000');
  expect(errors).toEqual([]);
});

test('children are untouched', async ({ page }) => {
  await open(page);
  await drag(page, 0.9, -0.7); await settled(page);
  await page.evaluate(() => { window.elTest.el.page = 4; window.elTest.el.display = 'single'; });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.elTest.children())).toEqual(await page.evaluate(() => window.elTest.before));
});

test('page states', async ({ page }) => {
  await open(page);
  const at = () => page.evaluate(() => ['left', 'right', 'current'].map(s => [...document.querySelectorAll(`le-pli-page:state(${s})`)].map(p => [...p.parentNode!.children].indexOf(p))));
  expect(await at()).toEqual([[], [0], [0]]);
  await page.evaluate(() => { window.elTest.el.page = 3; });
  expect(await at()).toEqual([[3], [4], [3, 4]]);
});

test('moved in the middle of a drag, the mouse still turns pages', async ({ page }) => {
  const errors = await open(page);
  await drag(page, 0.9, 0.4, { release: false });
  await page.evaluate(async () => { const el = window.elTest.el, at = el.parentNode!; el.remove(); at.append(el); await new Promise(r => setTimeout(r, 300)); });
  await page.mouse.up();
  await drag(page, 0.9, -0.7); await settled(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(errors).toEqual([]);
});

test('a page set before the pages arrive is kept', async ({ page }) => {
  await open(page, '?late&page=3');
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(3);
  await page.evaluate(async () => { window.elTest.addPages(); await new Promise(r => setTimeout(r, 300)); });
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(3);
  expect(await pixel(page, SPINE.x - 200, 260)).toBe('#ffff00');
});

test('a transformed ancestor does not shrink the pages', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => { document.body.style.transform = 'scale(0.5)'; document.body.style.transformOrigin = '0 0'; await new Promise(r => setTimeout(r, 300)); });
  expect(await page.evaluate(() => (window.elTest.el.firstElementChild as HTMLElement).offsetWidth)).toBe(400);
  // A finger on the scaled right page still takes it.
  await page.mouse.move(380, 160); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(380 - i * 10, 160); }
  await page.mouse.up(); await settled(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});

test('a page sees custom properties it inherits from the book', async ({ page }) => {
  await open(page, '?var');
  await expect.poll(() => pixel(page, SPINE.x + 200, 260), { timeout: 5000 }).toBe('#ff8000');
});

test('a page is drawn whole: its first margin and a rounded picture leave no gap', async ({ page }) => {
  // The first paragraph has a 40 px margin; for the picture see backface-visibility in the element's CSS.
  await page.goto(`${STAND}/element-test.html?rounded&page=3&gutter=none`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await expect.poll(() => pixel(page, SPINE.x + PAGE.width - 8, 500)).toBe('#ff00ff');
  expect(await pixel(page, SPINE.x + 8, 8)).toBe('#ff00ff');
  expect(await pixel(page, SPINE.x + 70, 200)).toBe('#888888'); // the picture itself, 20 px from the page's edge
});

for (const capture of ['', '&capture=fo']) {
  test(`a page keeps its own layout${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await page.goto(`${STAND}/element-test.html?layout=flex${capture}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
    // Centred by the page's own flex layout: as much room above the text as below it.
    const room = await page.evaluate(() => { const p = window.elTest.el.querySelector('le-pli-page')!, r = p.getBoundingClientRect(), a = p.firstElementChild!.getBoundingClientRect(), b = p.lastElementChild!.getBoundingClientRect(); return [a.top - 40 - r.top, r.bottom - b.bottom - 20]; });
    expect(room[0]).toBeGreaterThan(100);
    expect(Math.abs(room[0] - room[1])).toBeLessThan(2);
  });
}

test('a page styled display: block leaves no gap above its first margin', async ({ page }) => {
  await page.goto(`${STAND}/element-test.html?layout=block&gutter=none`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await expect.poll(() => pixel(page, SPINE.x + 200, 260)).toBe('#ff0000');
  expect(await pixel(page, SPINE.x + 8, 8)).toBe('#ff0000');
});

for (const capture of ['', '&capture=fo']) {
  test(`one page: the page turned last stands beside it, showing through as told${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await page.goto(`${STAND}/element-test.html?single&page=2${capture}`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
    const spine = await page.evaluate(() => { const r = window.elTest.el.querySelectorAll('le-pli-page')[2].getBoundingClientRect(); return Math.round(r.left); });
    const beside = () => pixel(page, spine - 40, 300), rgb = async () => { const c = await beside(); return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); };
    await expect.poll(() => pixel(page, spine + 100, 300)).toBe('#0000ff');
    expect(await page.evaluate(() => window.elTest.el.opening)).toBe(100); // raised, unless told otherwise
    const raised = await beside(); await page.evaluate(() => { window.elTest.el.opening = 180; }); await expect.poll(beside).not.toBe(raised);
    const flat = await beside(); // the book lies flat: nothing there
    await page.evaluate(() => { window.elTest.el.setAttribute('opening', '105'); window.elTest.el.setAttribute('show-through', '1'); });
    await expect.poll(beside).not.toBe(flat);
    const all = await rgb(); expect(all[1]).toBeGreaterThan(all[0] + 100); // page 1 is green, printed right through
    await page.evaluate(() => { window.elTest.el.showThrough = 0; });
    const none = await rgb(); expect(Math.max(...none) - Math.min(...none)).toBeLessThan(40); // opaque: the paper only
    await page.evaluate(() => { window.elTest.el.page = 0; });
    await expect.poll(beside).toBe(flat); // the first page: nothing has been turned
  });
}

test.describe('@2x', () => {
  test.use({ deviceScaleFactor: 2 });
  test('one page is drawn whole wherever it lies', async ({ page }) => {
    // Chrome used to take a page into its texture together with the CSS transform that placed it: a black strip.
    await page.goto(`${STAND}/element-test.html?single&page=2&rounded&gutter=none`);
    await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
    for (const width of [640, 653, 727]) {
      const box = await page.evaluate(w => { const e = window.elTest.el; e.style.width = `${w}px`; return new Promise<number[]>(r => setTimeout(() => { const b = e.querySelectorAll('le-pli-page')[2].getBoundingClientRect(); r([b.left, b.right, b.bottom]); }, 250)); }, width);
      const shot = PNG.sync.read(await page.screenshot()), at = (x: number, y: number) => { const i = (Math.round(y * 2) * shot.width + Math.round(x * 2)) * 4; return [...shot.data.slice(i, i + 3)]; };
      for (const [x, y] of [[box[0] + 6, 6], [box[0] + 6, box[2] - 8], [box[1] - 8, box[2] - 8]]) expect(at(x, y), `${width} px wide, at ${x}, ${y}`).toEqual([0, 0, 255]);
    }
  });
});

for (const capture of ['', '&capture=fo']) test(`goToPage leafs through to a far page, with only the pages nearby kept${capture}`, async ({ page, browserName }) => {
  const painted = !capture && browserName === 'chromium'; // (by the browser: HTML-in-Canvas)
  const errors = await open(page, `?many=120${capture}`);
  // Which pages have a picture shows from outside only as `drawable` (pages painted by the browser).
  const kept = () => page.evaluate(() => document.querySelectorAll('le-pli-page[drawable]').length);
  await expect.poll(() => pixel(page, SPINE.x + 200, 260)).toBe('#ff0000');
  if (painted) { expect(await kept()).toBeGreaterThan(3); expect(await kept()).toBeLessThan(14); }
  expect(await page.evaluate(() => window.elTest.el.goToPage(86, { finger: { x: 0.9, y: 0.8 }, bend: 0.5 }))).toBe(true);
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true); await settled(page);
  expect(await log(page)).toEqual(['turnstart {"direction":"forward","leaf":0}', 'turnend {"direction":"forward","leaf":0,"turned":true}', 'pagechange {"page":86,"previous":0,"reason":"jump"}']);
  await expect.poll(() => pixel(page, SPINE.x + 200, 260)).toBe('#0000ff'); await expect.poll(() => pixel(page, SPINE.x - 200, 260)).toBe('#00ff00');
  if (painted) await expect.poll(kept).toBeLessThan(14);
  // And a page nobody was near, at once.
  await page.evaluate(() => { window.elTest.el.page = 21; });
  await expect.poll(() => pixel(page, SPINE.x - 200, 260)).toBe('#ffff00');
  expect(errors).toEqual([]);
});

test('at rest the open pages are shown by the browser itself, not by the canvas', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'HTML-in-Canvas is Chromium only: elsewhere no page is ever in the canvas');
  await open(page, '?interaction=select');
  const inCanvas = () => page.evaluate(() => [...window.elTest.el.children].map(p => !!p.assignedSlot?.closest('canvas')));
  await expect.poll(inCanvas).toEqual([false, true, true, true, true, true]);
  // Nothing about the canvas is left to the browser to work out: where its own marks would lie is where the text is.
  await page.evaluate(() => { const c = window.elTest.el.shadowRoot!.querySelector('canvas')! as HTMLCanvasElement & { updateElementGeometry?: () => void }; (window as unknown as { told: number }).told = 0; c.updateElementGeometry = () => { (window as unknown as { told: number }).told++; }; });
  const box = await page.evaluate(() => { const r = window.elTest.el.children[0].querySelector('p')!.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
  expect(box).toEqual([SPINE.x + 20, 40]);
  await page.mouse.dblclick(SPINE.x + 50, 60); expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe('Words');
  await page.evaluate(() => { getSelection()!.removeAllRanges(); window.elTest.el.next(); }); await settled(page);
  await expect.poll(inCanvas).toEqual([true, false, false, true, true, true]);
  expect(await page.evaluate(() => (window as unknown as { told: number }).told)).toBe(0);
  expect(await page.evaluate(() => window.elTest.children())).toEqual(await page.evaluate(() => window.elTest.before)); // the pages themselves are not touched
});

test('a page changed while it lay open turns as it looks now', async ({ page }) => {
  await open(page); await page.waitForTimeout(200);
  await page.evaluate(() => (window.elTest.el.children[0] as HTMLElement).style.setProperty('--c', '#20c0c0')); await page.waitForTimeout(150);
  await drag(page, 0.9, 0.6, { release: false });
  await expect.poll(async () => { const p = await pixel(page, SPINE.x + 60, 400); return [1, 3, 5].every((i, k) => Math.abs(parseInt(p.slice(i, i + 2), 16) - [0x20, 0xc0, 0xc0][k]) < 60); }).toBe(true);
  await page.mouse.up(); await settled(page);
});

test('after a resize the open pages are there again, at their new size', async ({ page }) => {
  const errors = await open(page); await page.evaluate(() => { window.elTest.el.style.width = '600px'; });
  await expect.poll(() => page.evaluate(() => { const p = window.elTest.el.children[0]; return [p.getBoundingClientRect().width, !!p.assignedSlot?.closest('canvas')]; })).toEqual([300, false]);
  expect(await pixel(page, 450, 260)).toBe('#ff0000'); expect(errors).toEqual([]);
});
