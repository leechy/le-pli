import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 1200, height: 800 } });
type El = HTMLElement & { page: number; display: string; turning: boolean; pageCount: number };

async function open(page: Page) {
  await page.goto(`${STAND}/book.html?closed=side`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  return page.evaluate(() => {
    const el = document.querySelector('le-pli')!, r = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return { top: r.top, mid: r.left + r.width / 2, page: { width: first.width, height: first.height }, height: r.height };
  });
}

test('the cover turns as a board and the pages as paper', async ({ page }) => {
  const b = await open(page);
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).pageCount)).toBe(16);
  const changes: unknown[] = [];
  await page.exposeFunction('changed', (d: unknown) => changes.push(d));
  await page.evaluate(() => document.querySelector('le-pli')!.addEventListener('pagechange', e => (window as unknown as { changed(d: unknown): void }).changed((e as CustomEvent).detail)));
  const y = b.top + b.height / 2;
  for (let n = 0; n < 2; n++) {
    await page.mouse.move(b.mid + b.page.width * 0.9, y); await page.mouse.down();
    for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(b.mid + b.page.width * (0.9 - 1.6 * i / 30), y); }
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => (document.querySelector('le-pli') as El).turning), { timeout: 8000 }).toBe(false);
  }
  expect(changes).toEqual([{ page: 1, previous: 0, reason: 'turn' }, { page: 3, previous: 1, reason: 'turn' }]);
  await expect(page.locator('[data-ui=status]')).toHaveText('pp. 2–3 of 12');
});

test('display single from the switch', async ({ page }) => {
  await open(page);
  await page.locator('[data-ui=display]').selectOption('single');
  expect(await page.evaluate(() => (document.querySelector('le-pli') as El).display)).toBe('single');
  await expect(page.locator('[data-ui=status]')).toHaveText('cover');
});

test('the shadow of a lifted cover fades without steps', async ({ page }) => {
  await open(page);
  const line = await page.evaluate(async () => {
    const el = document.querySelector('le-pli') as HTMLElement, r = el.getBoundingClientRect(), pg = el.querySelector('le-pli-page') as HTMLElement;
    const mid = r.left + r.width / 2, y = r.top + (r.height - pg.offsetHeight) / 2 + pg.offsetHeight * 0.7;
    const ev = (type: string, u: number) => el.dispatchEvent(new PointerEvent(type, { clientX: mid + u * pg.offsetWidth, clientY: y, pointerId: 7, bubbles: true, pointerType: 'touch', isPrimary: true }));
    ev('pointerdown', 0.95);
    for (let i = 1; i <= 30; i++) { await new Promise(r => setTimeout(r, 16)); ev('pointermove', 0.95 - (0.7 * i) / 30); }
    await new Promise(r => setTimeout(r, 400));
    const c = el.shadowRoot!.querySelector('canvas')!, gl = c.getContext('webgl2')!;
    // Read right after the book's own frame, while the drawing buffer still holds it.
    const row = await new Promise<number[]>(done => requestAnimationFrame(() => requestAnimationFrame(() => {
      const px = new Uint8Array(c.width * 4); gl.readPixels(0, c.height - 1 - Math.round(c.height * 0.3), c.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      done(Array.from({ length: Math.floor(c.width / 2 / 4) }, (_, k) => px[(Math.round(c.width / 2) + k * 4) * 4]));
    })));
    ev('pointerup', 0.25);
    return row;
  });
  // The lit part of the title page right of the cover: from where the shadow starts to where it is gone.
  const start = line.findIndex(v => v > 150) + 1, shade = line.slice(start).filter(v => v > 150); // (+ 1: the first may be the cover's own edge, half cover and half page)
  expect(shade.length).toBeGreaterThan(40);
  expect(Math.max(...shade) - Math.min(...shade)).toBeGreaterThan(20); // there is a half-shadow to look at
  // A smooth fade: no jump between neighbours (4 device px apart) bigger than a few levels.
  const jumps = shade.slice(1).map((v, i) => Math.abs(v - shade[i]));
  expect(Math.max(...jumps)).toBeLessThan(5);
});

test('pressing a page casts no shadow across the spine', async ({ page }) => {
  await open(page);
  const darker = await page.evaluate(async () => {
    const el = document.querySelector('le-pli') as HTMLElement & { page: number; perspective: number };
    el.page = 3; await new Promise(r => setTimeout(r, 800));
    const r = el.getBoundingClientRect(), pg = el.querySelector('le-pli-page') as HTMLElement;
    const mid = r.left + r.width / 2, y = r.top + (r.height - pg.offsetHeight) / 2 + pg.offsetHeight * 0.5;
    const c = el.shadowRoot!.querySelector('canvas')!, gl = c.getContext('webgl2')!;
    /** 40 device px of the canvas row left of the spine (the left page). Read in the task that drew it. */
    const read = () => { const px = new Uint8Array(c.width * 4); gl.readPixels(0, Math.round(c.height / 2) + 40, c.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const spine = Math.round(c.width / 2); return Array.from({ length: 40 }, (_, k) => px[(spine - 40 + k) * 4]); };
    el.perspective = el.perspective; // draws the book at rest now
    const before = read();
    const ev = (type: string, u: number) => el.dispatchEvent(new PointerEvent(type, { clientX: mid + u * pg.offsetWidth, clientY: y, pointerId: 7, bubbles: true, pointerType: 'touch', isPrimary: true }));
    ev('pointerdown', 0.6); for (let i = 1; i <= 3; i++) { await new Promise(r => setTimeout(r, 16)); ev('pointermove', 0.6 - 0.01 * i); }
    await new Promise(r => setTimeout(r, 300));
    const pressed = await new Promise<number[]>(done => requestAnimationFrame(() => requestAnimationFrame(() => done(read()))));
    ev('pointerup', 0.57);
    return before.map((v, i) => v - pressed[i]);
  });
  expect(Math.max(...darker)).toBeLessThan(4);
});

for (const [way, from, side] of [['forward', 0.96, 1], ['back', -0.96, -1]] as const) {
  test(`a page brought over the spine casts no shadow back across it (${way})`, async ({ page }) => {
    await open(page);
    const darker = await page.evaluate(async ([from, side]) => {
      const el = document.querySelector('le-pli') as HTMLElement & { page: number; perspective: number };
      const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), r = el.getBoundingClientRect(), pg = el.querySelector('le-pli-page') as HTMLElement;
      const mid = r.left + r.width / 2, y = r.top + (r.height - pg.offsetHeight) / 2 + pg.offsetHeight * 0.5;
      const c = el.shadowRoot!.querySelector('canvas')!, gl = c.getContext('webgl2')!, spine = Math.round(c.width / 2);
      /** 40 device px of a canvas row next to the spine, on the side the page has left. Read in the task that drew it. */
      const read = () => { const px = new Uint8Array(c.width * 4); gl.readPixels(0, Math.round(c.height / 2) + 40, c.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return Array.from({ length: 40 }, (_, k) => px[(side > 0 ? spine + 2 + k : spine - 3 - k) * 4]); };
      // The page that comes to light on that side, as it lies there at rest.
      el.page = side > 0 ? 7 : 3; await wait(800); el.perspective = el.perspective; const rest = read();
      el.page = 5; await wait(800);
      const ev = (type: string, u: number) => el.dispatchEvent(new PointerEvent(type, { clientX: mid + u * pg.offsetWidth, clientY: y, pointerId: 7, bubbles: true, pointerType: 'touch', isPrimary: true }));
      ev('pointerdown', from); const out: number[] = [];
      for (let i = 1; i <= 30; i++) { await wait(16); ev('pointermove', from + ((-0.7 * side - from) * i) / 30); }
      await wait(500);
      out.push(...await new Promise<number[]>(done => requestAnimationFrame(() => requestAnimationFrame(() => done(read())))));
      ev('pointerup', -0.7 * side);
      return rest.map((v, i) => v - out[i]);
    }, [from, side] as const);
    expect(Math.max(...darker), darker.join(' ')).toBeLessThan(4);
  });
}

test('the mode switch sets interaction', async ({ page }) => {
  await open(page);
  await page.locator('[data-ui=interaction]').selectOption('select');
  expect(await page.evaluate(() => (document.querySelector('le-pli') as HTMLElement & { interaction: string }).interaction)).toBe('select');
  await page.goto(`${STAND}/book.html?interaction=read`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  expect(await page.evaluate(() => (document.querySelector('le-pli') as HTMLElement & { interaction: string }).interaction)).toBe('read');
  await expect(page.locator('[data-ui=interaction]')).toHaveValue('read');
});

test('one page: a finger put down changes nothing by the spine', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 700 });
  await page.goto(`${STAND}/book.html?display=single`);
  await page.addStyleTag({ content: '#bar { display: none !important } le-pli { height: 100vh !important }' });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { (document.querySelector('le-pli') as unknown as { page: number }).page = 4; });
  await page.waitForTimeout(800);
  const at = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('le-pli')!), n = (k: string) => parseFloat(s.getPropertyValue(k)); return { spine: n('--le-pli-right-x'), width: n('--le-pli-page-width'), top: n('--le-pli-top'), height: n('--le-pli-page-height') }; });
  // From just beside the spine to where the text begins, from above the book to its middle.
  const strip = async () => PNG.sync.read(await page.screenshot({ clip: { x: Math.round(at.spine) + 1, y: 2, width: Math.round(at.width / 14), height: Math.round(at.top + at.height / 2) } }));
  const rest = await strip();
  for (const x of [at.spine + at.width * 0.88, at.spine * 0.5]) {
    await page.mouse.move(x, at.top + at.height * 0.6); await page.mouse.down(); await page.waitForTimeout(400);
    const now = await strip(); let most = 0;
    for (let i = 0; i < rest.data.length; i += 4) most = Math.max(most, rest.data[i] - now.data[i]);
    expect(most, `pressed at ${Math.round(x)}`).toBeLessThan(12);
    await page.mouse.up(); await page.waitForTimeout(1500);
    await page.evaluate(() => { (document.querySelector('le-pli') as unknown as { page: number }).page = 4; }); await page.waitForTimeout(500);
  }
});
