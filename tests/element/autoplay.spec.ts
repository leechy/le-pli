import { test, expect, type Page } from '@playwright/test';
import type { Autoplay, AutoplayOptions } from '../../packages/le-pli/src/autoplay';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
type Win = { elTest: { el: HTMLElement & { page: number; turning: boolean }; log: string[]; createAutoplay(b: unknown, o?: AutoplayOptions): Autoplay }; auto: Autoplay; runs: boolean[] };

async function open(page: Page, query = '') { await page.goto(`${STAND}/element-test.html${query}`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 }); }
const play = (page: Page, o: Omit<AutoplayOptions, 'surface' | 'hand' | 'onchange'> = {}) => page.evaluate(o => { const w = window as unknown as Win; w.runs = []; w.auto = w.elTest.createAutoplay(w.elTest.el, { interval: 300, ...o, onchange: r => w.runs.push(r) }); }, o);
const now = (page: Page) => page.evaluate(() => { const w = window as unknown as Win; return { page: w.elTest.el.page, running: w.auto.running, runs: w.runs, turns: w.elTest.log.filter(l => l.startsWith('turnstart')).length, reasons: w.elTest.log.filter(l => l.startsWith('pagechange')).map(l => (JSON.parse(l.slice(11)) as { reason: string }).reason) }; });

test('it turns page after page, and from the last one leafs back to the first', async ({ page }) => {
  await open(page); await play(page); expect((await now(page)).running).toBe(true);
  await expect.poll(async () => (await now(page)).reasons, { timeout: 20000 }).toEqual(expect.arrayContaining(['turn', 'jump']));
  const { reasons } = await now(page); expect(reasons.indexOf('jump')).toBe(3); // three leaves, then back
  await expect.poll(async () => (await now(page)).reasons.length, { timeout: 20000 }).toBeGreaterThan(4); // and on again
});

test('told to, it stops at the end', async ({ page }) => {
  await open(page); await play(page, { atEnd: 'stop' });
  await expect.poll(async () => (await now(page)).running, { timeout: 20000 }).toBe(false); const at = await now(page); expect(at.page).toBe(5); expect(at.runs).toEqual([true, false]);
});

test('a touch stops it for good; with resumeAfter it goes on later', async ({ page }) => {
  await open(page); await play(page, { interval: 1500 }); await page.mouse.click(600, 400); expect((await now(page)).running).toBe(false);
  const { turns } = await now(page); await page.waitForTimeout(1200); expect((await now(page)).turns).toBe(turns);
  await page.evaluate(() => (window as unknown as Win).auto.dispose()); await play(page, { interval: 1500, resumeAfter: 900 }); await page.mouse.click(600, 400);
  const taken = (await now(page)).turns; expect((await now(page)).running).toBe(true); // (the click itself takes the page and lets it go) await page.waitForTimeout(600); expect((await now(page)).turns).toBe(taken); await expect.poll(async () => (await now(page)).turns).toBeGreaterThan(taken);
});

test('the wheel over the book does not stop it; out of sight it waits', async ({ page }) => {
  await open(page); await page.evaluate(() => { document.body.style.height = '4000px'; }); await play(page, { interval: 600 });
  await page.evaluate(() => scrollTo(0, 2500)); await page.waitForTimeout(700); const { turns } = await now(page); await page.waitForTimeout(1500); expect((await now(page)).turns).toBe(turns);
  await page.evaluate(() => scrollTo(0, 0)); await expect.poll(async () => (await now(page)).turns).toBeGreaterThan(turns);
  await page.mouse.move(400, 300); await page.mouse.wheel(0, 40); await page.waitForTimeout(100); expect((await now(page)).running).toBe(true);
});

test('with reduced motion it does not begin by itself, and stops when that is asked for', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await open(page); await play(page); expect((await now(page)).running).toBe(false);
  await page.evaluate(() => (window as unknown as Win).auto.start()); expect((await now(page)).running).toBe(true); // somebody's own wish
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(200); await page.emulateMedia({ reducedMotion: 'reduce' }); await expect.poll(async () => (await now(page)).running).toBe(false);
  await page.evaluate(() => (window as unknown as Win).auto.dispose()); await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(200); expect((await now(page)).running).toBe(false);
});
