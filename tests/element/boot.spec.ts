import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

// Before the library has loaded the book is laid out by a few rules and a small script (boot.ts); then the element takes
// over. Nothing may move at that moment, and what was seen stays as it was.
const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1300, height: 900 } });
type Bench = { boxes(): Record<string, number[]>; go(): Promise<void> };
async function open(page: Page, query: string) {
  await page.goto(`${STAND}/boot-test.html?${query}`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
}
const boxes = (page: Page) => page.evaluate(() => (window as unknown as { bootTest: Bench }).bootTest.boxes());
const go = (page: Page) => page.evaluate(() => (window as unknown as { bootTest: Bench }).bootTest.go());
/** The share of pixels of the book's box that differ at all, and by how much at most. */
async function shot(page: Page) { const [x, y, width, height] = (await boxes(page)).book; return PNG.sync.read(await page.screenshot({ clip: { x, y, width, height: Math.max(1, height) } })); }
function differ(a: PNG, b: PNG): { share: number; most: number } {
  expect([a.width, a.height]).toEqual([b.width, b.height]);
  let n = 0, most = 0;
  for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); if (d > 0) n++; most = Math.max(most, d); }
  return { share: n / (a.data.length / 4), most };
}

// Boxes: the book's, the open pages', and the paragraph after the book. Every size is tried odd and even: rounding is where they would part.
const BOOKS = ['', 'h=500', 'w=801', 'w=801&h=533', 'w=1200&h=400', 'w=500&h=700', 'page=3', 'page=3&w=777', 'page=7', 'page=7&side', 'side', 'pages=7&page=6', 'single', 'single&page=4&w=555', 'single&h=500&w=900',
  'room=20px 10px', 'room=20px 10px&h=520&w=901', 'aspect=2/3&w=803', 'covers&pasted', 'covers&pasted&w=803', 'covers&pasted&h=500&w=1100', 'covers&pasted&inset=12px', 'covers&pasted&inset=4%25&w=799', 'covers', 'covers&pasted&single',
  'made', 'made&w=803&h=555', 'covers&pasted&page=3', 'made&page=3', 'flex', 'block', 'gutter=none'];
for (const book of BOOKS) test(`nothing moves when the library takes over: ${book || 'a plain book'}`, async ({ page }) => {
  await open(page, book);
  const before = await boxes(page); await go(page); const after = await boxes(page);
  expect(before.book[3]).toBeGreaterThan(100); expect(before.book).toEqual(after.book); expect(before.after).toEqual(after.after);
  // What was shown before is where it is now. (More may be shown now: a cover made here, the pages of a book with boards.)
  const made = book.includes('made'), late = made || (book.includes('covers') && book.includes('page='));
  if (!late) expect(Object.keys(before).length).toBeGreaterThan(2);
  for (const [name, box] of Object.entries(before)) expect(after[name], name).toEqual(box);
});

for (const book of ['', 'page=3&w=777', 'h=500&w=1100', 'single', 'room=20px 10px', 'covers&pasted', 'flex', 'block', 'gutter=0.4']) for (const capture of ['', 'fo']) {
  test(`the picture is the same before and after: ${book || 'a plain book'}${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await open(page, book + (capture ? `&capture=${capture}` : ''));
    const before = await shot(page); await go(page); const after = await shot(page);
    const d = differ(before, after);
    // (Text is drawn by the same browser from the same elements at the same place.)
    expect(d.share, `most ${d.most}`).toBeLessThan(0.0005);
  });
}

test('a cover made from attributes is a board of its colour until its words come', async ({ page }) => {
  await open(page, 'made');
  const before = await shot(page); await go(page); const after = await shot(page);
  const at = (png: PNG, x: number, y: number) => [...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 3)];
  // Closed and in the middle: the board from 195 to 605 of 800. Near its corner there are no words.
  for (const [x, y] of [[215, 20], [590, 500], [400, 60]]) expect(at(before, x, y), `${x},${y}`).toEqual(at(after, x, y));
  expect(at(before, 100, 200)).toEqual([255, 255, 255]);
});

test('a book that is not shown is left to the element', async ({ page }) => {
  await page.goto(`${STAND}/boot-test.html?w=0`); await page.waitForFunction(() => document.title === 'ready');
  expect(await page.evaluate(() => document.querySelector('le-pli')!.hasAttribute('data-le-pli-boot'))).toBe(false);
});
