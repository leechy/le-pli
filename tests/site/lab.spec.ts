import { test, expect, type Page } from '@playwright/test';
import { SITE } from '../helpers/site';

const open = (page: Page, rest = '', prefix = '') => page.goto(`${SITE}${prefix}/lab/${rest}`);
const book = (page: Page) => page.locator('[data-lab] le-pli');
const paper = (page: Page, name: string) => page.locator(`[data-lab-paper="${name}"]`);
// (each kind of paper has sliders of its own: the ones shown)
const slider = (page: Page, key: string) => page.locator(`[data-lab-value="${key}"]:visible`);
// (eight pages, and a cover with its endpaper at either end)
const live = (page: Page) => expect.poll(() => book(page).evaluate((el: any) => el.pageCount ?? 0)).toBe(12);
const pressed = (page: Page) => page.locator('[data-lab-paper][aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-lab-paper')));
const noWebGL2 = (page: Page) => page.addInitScript(() => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return type === 'webgl2' ? null : (real as any).call(this, type, ...rest);
  } as any;
});

test('the lab is a live book on book paper, with four papers to choose from', async ({ page }) => {
  await open(page);
  await expect(page.locator('h1')).toHaveCount(1);
  await live(page);
  const names = await page.locator('[data-lab-paper]').evaluateAll((els) => els.map((e) => e.getAttribute('data-lab-paper')));
  expect(names).toEqual(['newspaper', 'book', 'magazine', 'card']);
  expect(await pressed(page)).toEqual(['book']);
  expect(await book(page).evaluate((el: any) => el.paper)).toBe('book');
  await expect(page.locator('header a[data-nav][aria-current="page"]')).toHaveText('Paper lab');
});

test('choosing a paper changes the book, the sliders and the address', async ({ page }) => {
  await open(page);
  await live(page);
  await paper(page, 'card').click();
  expect(await pressed(page)).toEqual(['card']);
  expect(await book(page).evaluate((el: any) => el.paper)).toBe('card');
  // (the values the library has for card)
  await expect(slider(page, 'thickness')).toHaveValue('1');
  await expect(slider(page, 'weight')).toHaveValue('0.9');
  await expect(slider(page, 'air')).toHaveValue('6');
  expect(new URL(page.url()).hash).toBe('#paper=card');
  await expect(page.locator('[data-lab-use]')).toContainText('<le-pli paper="card">');
});

test('a moved slider makes a paper of your own: no preset is chosen, and the address keeps it', async ({ page }) => {
  await open(page);
  await live(page);
  await slider(page, 'thickness').fill('0.3');
  expect(await pressed(page)).toEqual([]);
  await expect(page.locator(`[data-lab-output="thickness"]:visible`)).toHaveText('0.3');
  expect(new URL(page.url()).hash).toBe('#paper=book&thickness=0.3');
  // Back at the paper's own value it is that paper again.
  await slider(page, 'thickness').fill('0.6');
  expect(await pressed(page)).toEqual(['book']);
  expect(new URL(page.url()).hash).toBe('');
});

test('a shared address opens the lab as it was left', async ({ page }) => {
  await open(page, '#paper=card&thickness=0.3&air=2');
  await live(page);
  expect(await book(page).evaluate((el: any) => el.paper)).toBe('card');
  await expect(slider(page, 'thickness')).toHaveValue('0.3');
  await expect(slider(page, 'weight')).toHaveValue('0.9');
  await expect(slider(page, 'air')).toHaveValue('2');
  expect(await pressed(page)).toEqual([]);
});

test('an address with nonsense in it opens the lab as new', async ({ page }) => {
  await open(page, '#paper=granite&thickness=900&weight=abc');
  await live(page);
  expect(await pressed(page)).toEqual(['book']);
  await expect(slider(page, 'thickness')).toHaveValue('0.6');
  await expect(slider(page, 'weight')).toHaveValue('0.6');
});

test('the button turns a page, and the side view shows the sheet in the air', async ({ page }) => {
  await open(page);
  await live(page);
  const side = page.locator('[data-lab-side]');
  await expect(side).toHaveAttribute('data-sheet', 'flat');
  const from = await book(page).evaluate((el: any) => el.page);
  await page.locator('[data-lab-turn="slow"]').click();
  await expect(side).toHaveAttribute('data-sheet', 'turning');
  await expect.poll(() => book(page).evaluate((el: any) => el.page), { timeout: 20000 }).toBeGreaterThan(from);
  await expect(side).toHaveAttribute('data-sheet', 'flat', { timeout: 20000 });
});

test('at the last page the button leafs back to the first', async ({ page }) => {
  await open(page);
  await live(page);
  await book(page).evaluate((el: any) => { el.page = el.pageCount - 1; });
  await page.locator('[data-lab-turn="once"]').click();
  await expect.poll(() => book(page).evaluate((el: any) => el.page), { timeout: 20000 }).toBe(0);
});

test('the lab in Russian', async ({ page }) => {
  await open(page, '', '/ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toContainText(/[а-я]/i);
  await expect(paper(page, 'card')).toContainText(/[а-я]/i);
});

test('on a phone: one page at a time, and nothing wider than the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await live(page);
  expect(await book(page).evaluate((el: any) => el.display)).toBe('single');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const key of ['thickness', 'weight', 'air']) {
    const box = (await slider(page, key).boundingBox())!;
    expect(box.x + box.width, key).toBeLessThanOrEqual(390);
  }
});

test('where the book cannot be drawn, the lab says so and offers nothing that would do nothing', async ({ page }) => {
  await noWebGL2(page);
  await open(page);
  await expect(page.locator('[data-lab-unavailable]')).toBeVisible();
  await expect(page.locator('[data-lab-controls]')).toBeHidden();
});

test('the home page leads to the lab and names its papers', async ({ page }) => {
  await page.goto(SITE + '/');
  const teaser = page.locator('[data-lab-teaser]');
  for (const name of ['Newspaper', 'Book', 'Magazine', 'Card']) await expect(teaser).toContainText(name);
  await expect(teaser.locator('a')).toHaveAttribute('href', '/lab/');
});

test('the book has a hard cover outside and soft pages inside', async ({ page }) => {
  await open(page);
  await live(page);
  const kinds = await book(page).evaluate((el) => [...el.children].map((p) => (p.hasAttribute('cover') ? 'cover' : p.hasAttribute('pasted') ? 'pasted' : 'page')));
  expect(kinds.slice(0, 2)).toEqual(['cover', 'pasted']);
  expect(kinds.slice(-2)).toEqual(['pasted', 'cover']);
  expect(kinds.filter((k) => k === 'page')).toHaveLength(8);
  // It opens inside, on the paper: the cover is there to be turned to.
  expect(await book(page).evaluate((el: any) => el.page)).toBeGreaterThan(1);
});

test('turning the cover shows a board in the side view: one straight line from the spine', async ({ page }) => {
  await open(page);
  await live(page);
  await book(page).evaluate((el: any) => { el.page = 0; });
  // (closed, the book stays beside its spine: the spine is under the middle of the drawing at every page)
  expect(await book(page).evaluate((el: any) => el.closedPosition)).toBe('side');
  await page.locator('[data-lab-turn="slow"]').click();
  await expect(page.locator('[data-lab-side]')).toHaveAttribute('data-sheet', 'turning');
  const points = await book(page).evaluate((el: any) => el.section && [...el.section.section.points]);
  expect(points).toHaveLength(4);
  expect(points.slice(0, 2)).toEqual([0, 0]);
});

test('the side view stands over the book, as wide as the book and at its scale', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await live(page);
  const g = await page.evaluate(() => {
    const side = document.querySelector('[data-lab-side]')!.getBoundingClientRect();
    const el = document.querySelector('[data-lab] le-pli') as any, box = el.getBoundingClientRect();
    const [block, inline] = getComputedStyle(el).getPropertyValue('--le-pli-room').trim().split(/\s+/).map(parseFloat);
    // (where the pages lie: the element less the room it keeps around them)
    const pages = { left: box.left + inline, right: box.right - inline, top: box.top + block, bottom: box.bottom - block };
    return { side: { left: side.left, right: side.right, bottom: side.bottom, top: side.top }, pages, scale: (document.querySelector('[data-lab-side]') as HTMLElement).dataset.scale };
  });
  expect(Math.abs(g.side.left - g.pages.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(g.side.right - g.pages.right)).toBeLessThanOrEqual(1);
  expect(g.side.bottom).toBeLessThanOrEqual(g.pages.top);
  expect(g.scale).toBe('1');
  // Both are on the screen at once.
  expect(g.side.top).toBeGreaterThanOrEqual(0);
  expect(g.pages.bottom).toBeLessThanOrEqual(800);
});
