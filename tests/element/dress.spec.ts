import { test, expect, type Page } from '@playwright/test';
import { PNG } from 'pngjs';

const STAND = process.env.LE_PLI_STAND ?? 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });
// <le-pli> is 800 wide: two pages of 400×533, the spine at x = 400. The author's six pages are solid colours.
async function open(page: Page, query: Record<string, string> = {}) {
  await page.goto(`${STAND}/element-test.html?${new URLSearchParams(query)}`); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 }); await page.waitForTimeout(300);
}
async function at(page: Page, points: [number, number][]) { const { data, width } = PNG.sync.read(await page.screenshot()), k = width / page.viewportSize()!.width; return points.map(([x, y]) => { const i = (Math.round(y * k) * width + Math.round(x * k)) * 4; return [...data.slice(i, i + 3)]; }); }
const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const go = async (page: Page, n: number) => { await page.evaluate(n => { window.elTest.el.page = n; }, n); await page.waitForTimeout(400); };
const hideHtml = (page: Page) => page.evaluate(() => { (window.elTest.el.shadowRoot!.querySelector('.pages') as HTMLElement).style.opacity = '0'; });
const COVER = { 'cover-title': 'A title', 'cover-author': 'An author', 'cover-color': '#336655', 'cover-back': 'What it is about' };

for (const capture of ['', 'fo']) {
  test(`the shade lies by the spine, on either side, alike where a page lies and where it is drawn${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await open(page, capture ? { capture } : {}); await go(page, 3); // yellow on the left, magenta on the right
    const points: [number, number][] = [[396, 300], [380, 300], [340, 300], [4, 300], [404, 300], [420, 300], [460, 300], [796, 300]];
    const rest = await at(page, points); expect(rest[2]).toEqual([255, 255, 0]); expect(rest[3]).toEqual([255, 255, 0]); expect(rest[6]).toEqual([255, 0, 255]); expect(rest[7]).toEqual([255, 0, 255]);
    expect(rest[0][0]).toBeLessThan(242); expect(rest[1][0]).toBeLessThan(253); expect(rest[1][0]).toBeGreaterThan(rest[0][0]); expect(rest[4][0]).toBeLessThan(242);
    await hideHtml(page); const drawn = await at(page, points); points.forEach((p, i) => expect(far(rest[i], drawn[i]), String(p)).toBeLessThanOrEqual(2));
  });
}

test('one page: the shade is by the spine whichever page it is; gutter and --le-pli-gutter say how dark', async ({ page }) => {
  await open(page, { single: '' }); const left = await page.evaluate(() => Math.round(window.elTest.el.children[0].getBoundingClientRect().left));
  for (const n of [0, 1, 2]) { await go(page, n); const [by, middle, edge] = await at(page, [[left + 3, 300], [left + 200, 300], [left + 394, 300]]); expect(far(by, middle), `page ${n}`).toBeGreaterThan(10); expect(far(edge, middle)).toBe(0); }
  const dark = async () => { const [a, b] = await at(page, [[left + 3, 300], [left + 200, 300]]); return far(a, b); };
  await go(page, 0); const usual = await dark(); await page.evaluate(() => window.elTest.el.setAttribute('gutter', '0.4')); expect(await dark()).toBeGreaterThan(usual * 2);
  await page.evaluate(() => window.elTest.el.setAttribute('gutter', 'none')); expect(await dark()).toBe(0);
  await page.evaluate(() => { const el = window.elTest.el; el.removeAttribute('gutter'); el.paper = 'newspaper'; }); expect(await dark()).toBeLessThan(usual);
  await page.evaluate(() => { const el = window.elTest.el; el.style.setProperty('--le-pli-gutter', 'none'); el.style.width = '790px'; }); await page.waitForTimeout(400); expect(await dark()).toBe(0);
});

for (const capture of ['', 'fo']) {
  test(`a cover from its title, author and colour, with endpapers inside${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await open(page, { ...COVER, endpaper: '#ffcc00', 'cover-inset': '10px', ...(capture ? { capture } : {}) });
    expect(await page.evaluate(() => { const el = window.elTest.el; return [el.pageCount, el.querySelector('.le-pli-cover-title')!.textContent, el.querySelector('.le-pli-cover-author')!.textContent, el.querySelector('.le-pli-cover-text')!.textContent]; })).toEqual([10, 'A title', 'An author', 'What it is about']);
    const near = (c: number[], want: number[]) => expect(far(c, want), `${c} for ${want}`).toBeLessThan(26);
    near((await at(page, [[600, 440]]))[0], [0x33, 0x66, 0x55]); // the front board
    await go(page, 1); const [sheet, spine, edge, top, first] = await at(page, [[200, 300], [395, 300], [9, 300], [200, 4], [600, 300]]);
    near(sheet, [255, 204, 0]); near(spine, [255, 204, 0]); near(edge, [0x33, 0x66, 0x55]); near(top, [0x33, 0x66, 0x55]); expect(first).toEqual([255, 0, 0]);
    await go(page, 8); const [last, inner, rim] = await at(page, [[200, 300], [600, 300], [791, 300]]); expect(last).toEqual([0, 255, 255]); near(inner, [255, 204, 0]); near(rim, [0x33, 0x66, 0x55]);
    await go(page, 9); near((await at(page, [[200, 440]]))[0], [0x33, 0x66, 0x55]);
    // In its picture as well as in place.
    await go(page, 1); await hideHtml(page); const drawn = await at(page, [[200, 300], [9, 300]]); near(drawn[0], [255, 204, 0]); near(drawn[1], [0x33, 0x66, 0x55]);
    expect(errors).toEqual([]);
  });
}

test('an endpaper of your own class, styles over ours, and a blank page where the count is odd', async ({ page }) => {
  await open(page, { ...COVER, endpaper: 'mine' });
  await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.mine{background:rgb(1 2 200)} .le-pli-cover{background:rgb(9 90 9)}'; document.head.append(s); window.elTest.el.children[3].remove(); }); await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.elTest.el.pageCount)).toBe(10); // five of the author's, the blank one, the cover's four
  expect((await at(page, [[600, 440]]))[0]).toEqual([9, 90, 9]); await go(page, 1); expect((await at(page, [[200, 300]]))[0]).toEqual([1, 2, 200]);
  // The blank one has no background: plain paper, not black.
  await go(page, 7); const [blank] = await at(page, [[200, 300]]); expect(Math.min(...blank)).toBeGreaterThan(220);
});

test('the cover follows its attributes, stays outside whatever is added, and goes with them', async ({ page }) => {
  await open(page, COVER);
  await page.evaluate(() => { const el = window.elTest.el; el.coverTitle = 'Another'; const p = document.createElement('le-pli-page'); p.id = 'seventh'; el.append(p); el.append(document.createElement('le-pli-page')); }); await page.waitForTimeout(200);
  expect(await page.evaluate(() => [window.elTest.el.pageCount, document.querySelector('.le-pli-cover-title')!.textContent])).toEqual([12, 'Another']);
  await go(page, 11); expect(await page.evaluate(() => document.querySelector('.le-pli-cover-back')!.matches(':state(left)'))).toBe(true);
  await page.evaluate(() => { for (const n of ['cover-title', 'cover-author', 'cover-color', 'cover-back']) window.elTest.el.removeAttribute(n); }); await page.waitForTimeout(200);
  expect(await page.evaluate(() => [window.elTest.el.pageCount, document.querySelectorAll('.le-pli-cover, .le-pli-endpaper, .le-pli-blank').length])).toEqual([8, 0]);
});

test('page numbers: on the pages, not on covers, by the outer edge; off, no trace of them', async ({ page }) => {
  await open(page, { ...COVER, 'page-numbers': '' });
  const seen = () => page.evaluate(() => [...window.elTest.el.children].map(p => { const c = getComputedStyle(p, '::after'); return c.content === 'none' || c.content === 'normal' ? '-' : `${c.content.replace(/"/g, '')} ${c.textAlign}`; }));
  expect(await seen()).toEqual(['-', '-', '1 right', '2 left', '3 right', '4 left', '5 right', '6 left', '-', '-']);
  await page.evaluate(() => { window.elTest.el.pageNumbers = 7; window.elTest.el.display = 'single'; }); expect((await seen()).slice(2, 5)).toEqual(['7 right', '8 right', '9 right']);
  await page.evaluate(() => { const s = document.createElement('style'); s.textContent = 'le-pli{--le-pli-number-align:center}'; document.head.append(s); }); expect((await seen())[3]).toBe('8 center');
  await page.evaluate(() => { for (const n of ['page-numbers', 'cover-title', 'cover-author', 'cover-color', 'cover-back']) window.elTest.el.removeAttribute(n); });
  expect(await page.evaluate(() => window.elTest.children())).toEqual(await page.evaluate(() => window.elTest.before));
});

const boxes = (page: Page) => page.evaluate(() => [...window.elTest.el.children].filter(p => p.matches(':state(current)')).map(p => { const r = p.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
for (const capture of ['', 'fo']) {
  test(`the cover is seen round the pages on both sides, at rest and in the air${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await open(page, { ...COVER, 'cover-inset': '12px', ...(capture ? { capture } : {}) }); const board = [0x33, 0x66, 0x55], isBoard = (c: number[]) => far(c, board) < 26;
    const [[l0, t0, r0, b0]] = await boxes(page); // the closed book: its front board
    await go(page, 3); const [left, right] = await boxes(page);
    expect([left[1], left[3], right[1], right[3]]).toEqual([t0 + 12, b0 - 12, t0 + 12, b0 - 12]); expect(left[2]).toBe(right[0]); expect(right[2]).toBe(r0 - 12); expect(right[0]).toBe(l0);
    const mid = Math.round((t0 + b0) / 2), rims: [number, number][] = [[left[0] - 6, mid], [left[0] + 60, t0 + 6], [left[0] + 60, b0 - 6], [r0 - 6, mid], [r0 - 60, t0 + 6], [r0 - 60, b0 - 6]];
    for (const c of await at(page, rims)) expect(isBoard(c), String(c)).toBe(true);
    // A page's own colour goes right up to its edge, in its picture too.
    const inside: [number, number][] = [[left[0] + 2, mid], [right[2] - 3, mid]]; const rest = await at(page, inside); await hideHtml(page); const drawn = await at(page, inside);
    expect(rest).toEqual([[0, 255, 0], [0, 0, 255]]); inside.forEach((_, i) => expect(far(rest[i], drawn[i])).toBeLessThanOrEqual(2)); for (const c of await at(page, rims)) expect(isBoard(c)).toBe(true);
    // The leaf in the air is no larger than it lay: the board is seen beyond it, where it was.
    await page.evaluate(() => { window.elTest.el.next(); }); await page.waitForTimeout(120); const [a, b] = await at(page, [rims[0], rims[2]]); expect(isBoard(a)).toBe(true); expect(isBoard(b)).toBe(true);
  });
}

test('pages of your own marked cover: boards, larger than the rest, with endpapers of their colour put in', async ({ page }) => {
  await open(page); await page.evaluate(() => { const c = window.elTest.el.children; (c[0] as HTMLElement).setAttribute('cover', ''); (c[5] as HTMLElement).setAttribute('cover', ''); }); await page.waitForTimeout(600);
  expect(await page.evaluate(() => [...window.elTest.el.children].map(p => p.className || (p.hasAttribute('cover') ? 'cover' : 'page')))).toEqual(['cover', 'le-pli-endpaper le-pli-endpaper-front', 'page', 'page', 'page', 'page', 'le-pli-endpaper le-pli-endpaper-back', 'cover']);
  const [[, top, right, bottom]] = await boxes(page); await go(page, 1); const [, first] = await boxes(page); expect(first[1]).toBeGreaterThan(top + 4); expect(first[2]).toBeLessThan(right - 4);
  const [rim] = await at(page, [[Math.round(right) - 3, Math.round((top + bottom) / 2)]]); expect(far(rim, [0, 255, 255])).toBeLessThan(20); // each board is lined in its own cover's colour
  await page.evaluate(() => { window.elTest.el.coverInset = 0; }); await page.waitForTimeout(400); expect((await boxes(page))[1][1]).toBe((await boxes(page))[0][1]);
  await page.evaluate(() => { for (const p of window.elTest.el.querySelectorAll('[cover]')) p.removeAttribute('cover'); }); await page.waitForTimeout(300); expect(await page.evaluate(() => window.elTest.children())).toEqual(await page.evaluate(() => window.elTest.before));
});

const PICTURE = (a: string, b: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect width="80" height="100" fill="${a}"/><rect x="15" y="15" width="50" height="70" fill="${b}"/></svg>`)}") 0 0/100% 100%`;
for (const capture of ['', 'fo']) test(`covers that are pictures: the boards take the pictures' colour at the edge, unless cover-color says${capture ? ' (fallback)' : ''}`, async ({ page }) => {
  await open(page, capture ? { capture } : {});
  await page.evaluate(([a, b]) => { const c = window.elTest.el.children, f = c[0] as HTMLElement, l = c[5] as HTMLElement; for (const [e, bg] of [[f, a], [l, b]] as const) { e.style.background = bg; e.textContent = ''; e.setAttribute('cover', ''); } }, [PICTURE('#c03020', '#ffffff'), PICTURE('#208040', '#000000')]);
  const lining = () => page.evaluate(() => [...document.querySelectorAll('.le-pli-endpaper')].map(e => (e as HTMLElement).style.getPropertyValue('--le-pli-cover-color')));
  await expect.poll(lining).toEqual(['rgb(192 48 32)', 'rgb(32 128 64)']); await go(page, 1); await page.waitForTimeout(400);
  const [[l, t], [, , r]] = await page.evaluate(() => { const q = window.elTest.el.querySelectorAll('.le-pli-endpaper-front')[0].getBoundingClientRect(); return [[q.left, q.top], [0, 0, q.right + q.width]]; }) as number[][];
  const [front, back] = await at(page, [[l + 3, t + 200], [r - 3, t + 200]]); expect(far(front, [192, 48, 32])).toBeLessThan(20); expect(far(back, [32, 128, 64])).toBeLessThan(20);
  await page.evaluate(() => window.elTest.el.setAttribute('cover-color', '#102030')); await expect.poll(lining).toEqual(['#102030', '#102030']); expect(await page.evaluate(() => [window.elTest.el.pageCount, document.querySelectorAll('.le-pli-cover').length])).toEqual([8, 0]);
});

test('a cover in the air is a board: as thick as told, with sides of its colour; lying down it is as it was', async ({ page }) => {
  // Seen on its edge, straight up: what is dark green there is its thickness.
  await open(page, COVER); const mid = await page.evaluate(() => { const r = window.elTest.el.children[0].getBoundingClientRect(); return [r.left, r.top + r.height / 2]; });
  await page.evaluate(() => { const real = performance.now.bind(performance); (window as unknown as { shift: number | null }).shift = null; performance.now = () => (window as unknown as { shift: number | null }).shift ?? real(); });
  const upright = async (thickness: string) => {
    await page.evaluate(v => { window.elTest.el.setAttribute('cover-thickness', v); }, thickness); await page.waitForTimeout(100);
    return page.evaluate(async ([x, y]) => {
      const w = window as unknown as { shift: number | null }, el = window.elTest.el, c = el.shadowRoot!.querySelector('canvas')!, gl = c.getContext('webgl2')!, t0 = performance.now(), frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
      w.shift = t0; el.next(); const seen: number[] = [];
      for (let t = 0; t < 600; t += 8) { w.shift = t0 + t; await frame(); const px = new Uint8Array(c.width * 4), r = c.getBoundingClientRect(); gl.readPixels(0, c.height - 1 - Math.round((y - r.top) * c.height / r.height), c.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < c.width; i++) if (px[i * 4 + 3] > 200 && px[i * 4 + 1] > px[i * 4] + 15 && px[i * 4 + 1] < 125 && Math.abs(i * r.width / c.width + r.left - x) < 60) n++; seen.push(n * r.width / c.width); }
      w.shift = t0 + 1e5; await new Promise(r => setTimeout(r, 200)); w.shift = null; el.page = 0; await new Promise(r => setTimeout(r, 200)); return seen;
    }, mid);
  };
  const thin = await upright('0'), usual = await upright('10px'), thick = await upright('24px');
  // Where the thinnest of them is seen on its edge, and just about it (the browser's frames are not quite the same each time).
  const at90 = thin.findIndex((n, i) => i > 8 && n < 6), about = (a: number[]) => Math.max(...a.slice(at90, at90 + 3)); expect(at90).toBeGreaterThan(8);
  expect(about(thin)).toBeLessThan(6); expect(about(usual)).toBeGreaterThan(about(thin) + 3); expect(about(thick)).toBeGreaterThan(about(usual) + 6);
});
