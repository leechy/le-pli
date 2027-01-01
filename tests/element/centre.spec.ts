import { test, expect, type Page } from '@playwright/test';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1000, height: 640 } });
type El = HTMLElement & { page: number; turning: boolean; pageCount: number; closedPosition: string; display: string };

async function open(page: Page, query = '') {
  await page.goto(`${STAND}/book.html?dress${query}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await page.waitForTimeout(300);
}
/** Where page `i` lies, and the book's own box. */
const box = (page: Page, i: number) => page.evaluate(i => { const e = document.querySelector('le-pli')!, r = e.querySelectorAll('le-pli-page')[i].getBoundingClientRect(), b = e.getBoundingClientRect(); return { x: r.left, width: r.width, top: r.top, height: r.height, middle: b.left + b.width / 2 }; }, i);
const centre = (b: { x: number; width: number }): number => b.x + b.width / 2;
const set = async (page: Page, i: number) => { await page.evaluate(i => { const e = document.querySelector('le-pli') as El; e.page = i < 0 ? e.pageCount + i : i; }, i); await page.waitForTimeout(400); };

test('closed, a book lies in the middle; open, its spine does; beside the spine if told so', async ({ page }) => {
  await open(page);
  let b = await box(page, 0); expect(Math.abs(centre(b) - b.middle)).toBeLessThan(1);
  const last = await page.evaluate(() => (document.querySelector('le-pli') as El).pageCount - 1);
  await set(page, -1); b = await box(page, last); expect(Math.abs(centre(b) - b.middle)).toBeLessThan(1);
  await set(page, 3); b = await box(page, 4); expect(Math.abs(b.x - b.middle)).toBeLessThan(1);
  await set(page, 0);
  await page.evaluate(() => document.querySelector('le-pli')!.setAttribute('closed-position', 'side')); await page.waitForTimeout(100);
  b = await box(page, 0); expect(Math.abs(b.x - b.middle)).toBeLessThan(1);
  await page.evaluate(() => document.querySelector('le-pli')!.removeAttribute('closed-position')); await page.waitForTimeout(100);
  b = await box(page, 0); expect(Math.abs(centre(b) - b.middle)).toBeLessThan(1);
});

test('a finger opens the cover from the middle, and closes it again', async ({ page }) => {
  await open(page);
  let b = await box(page, 0); const y = b.top + b.height / 2;
  const drag = async (from: number, to: number) => {
    await page.mouse.move(from, y); await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(from + ((to - from) * i) / 20, y); await page.waitForTimeout(12); }
    await page.mouse.up(); await expect.poll(() => page.evaluate(() => (document.querySelector('le-pli') as El).turning), { timeout: 8000 }).toBe(false);
  };
  await drag(b.x + b.width * 0.95, b.x - b.width * 0.3);
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).page)).toBe(1);
  b = await box(page, 2); expect(Math.abs(b.x - b.middle)).toBeLessThan(1);
  await drag(b.x - b.width * 0.95, b.x + b.width * 0.6);
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).page)).toBe(0);
  b = await box(page, 0); expect(Math.abs(centre(b) - b.middle)).toBeLessThan(1);
});

test('one page: the back endpaper is the last page, by hand and by the property', async ({ page }) => {
  await open(page, '&display=single');
  await set(page, -1);
  const at = () => page.evaluate(() => { const e = document.querySelector('le-pli') as El & { next(): boolean }; return { page: e.page, count: e.pageCount, next: e.next() }; });
  const end = await at(); expect(end.page).toBe(end.count - 2); expect(end.next).toBe(false);
});

for (const capture of ['', '&capture=fo']) test(`closed in the middle, the page under the pointer is the one drawn there${capture ? ' (fallback)' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 }); // (<le-pli> is 800 wide, a page 400)
  await page.goto(`${STAND}/element-test.html?centred${capture}`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 }); await page.waitForTimeout(300);
  const at = (x: number) => page.evaluate(x => { const e = document.elementFromPoint(x, 60)!.closest('le-pli-page'); return e ? [...e.parentNode!.children].indexOf(e) : -1; }, x);
  expect([await at(150), await at(230), await at(570), await at(650)]).toEqual([-1, 0, 0, -1]);
  await page.evaluate(() => { (window as unknown as { elTest: { el: El } }).elTest.el.page = 5; }); await page.waitForTimeout(300);
  expect([await at(150), await at(230), await at(570), await at(650)]).toEqual([-1, 5, 5, -1]);
});
