import { test, expect, type Page } from '@playwright/test';

const STAND = 'http://127.0.0.1:5189';
test.use({ viewport: { width: 900, height: 700 } });

async function open(page: Page, query = '') {
  await page.goto(`${STAND}/element-test.html${query}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
}

test('underPoint finds text, a margin, a link and a button', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const p = document.querySelector('#plain p')!, t = p.firstChild as Text, range = document.createRange();
    range.setStart(t, 2); range.setEnd(t, 4); const w = range.getBoundingClientRect();
    const a = p.querySelector('a')!.getBoundingClientRect(), b = p.querySelector('button')!.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const at = (x: number, y: number) => window.elTest.underPoint(x, y);
    return {
      word: at(w.left + w.width / 2, w.top + w.height / 2),
      margin: at(pr.left + 10, pr.top + 15),       // the paragraph's left padding
      below: at(pr.left + 500, pr.bottom + 15),    // under the text, beside the input
      link: at(a.left + a.width / 2, a.top + a.height / 2),
      button: at(b.left + b.width / 2, b.top + b.height / 2),
    };
  });
  expect(r).toEqual({ word: 'text', margin: 'blank', below: 'blank', link: 'control', button: 'control' });
});

/** Where the n-th page's first line and link are, in client px (they lie where the page is drawn, at rest). */
async function places(page: Page, n: number) {
  return page.evaluate(i => {
    const pg = window.elTest.el.querySelectorAll('le-pli-page')[i], line = pg.querySelector('p')!.getBoundingClientRect(), a = pg.querySelector('a')!.getBoundingClientRect();
    // The line's text: "Words on #rrggbb", about 230 px of 30 px type; `inside` is well within it.
    return { line: { x: line.left + 20, y: line.top + 20, right: line.left + 300, inside: line.left + 170 }, link: { x: a.left + a.width / 2, y: a.top + a.height / 2 }, page: pg.getBoundingClientRect().toJSON() };
  }, n);
}
/** Pointer events with a pointer type, as a finger would send them (Playwright's touchscreen only taps). */
async function finger(page: Page, from: [number, number], to: [number, number], ms: number, pointerType = 'touch') {
  await page.evaluate(async ([f, t, ms, pointerType]) => {
    const el = window.elTest.el, n = Math.max(2, Math.round(ms / 16));
    const ev = (type: string, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 9, pointerType, isPrimary: true, bubbles: true, composed: true }));
    ev('pointerdown', f[0], f[1]);
    for (let i = 1; i <= n; i++) { await new Promise(r => setTimeout(r, 16)); ev('pointermove', f[0] + ((t[0] - f[0]) * i) / n, f[1] + ((t[1] - f[1]) * i) / n); }
    ev('pointerup', t[0], t[1]);
  }, [from, to, ms, pointerType] as const);
  await page.waitForTimeout(100);
}
const turning = (page: Page) => expect.poll(() => page.evaluate(() => window.elTest.el.turning), { timeout: 8000 }).toBe(false);

for (const capture of ['', 'fo']) {
  test(`the text under the pointer is the text drawn there${capture ? ' (fallback)' : ''}`, async ({ page }) => {
    await open(page, capture ? '?capture=fo' : '');
    // The right page (page 0) is drawn from x 400 to 800: its own text is found there.
    const at = (x: number, y: number) => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y)!.closest('le-pli-page'); return e ? [...e.parentNode!.children].indexOf(e) : -1; }, [x, y]);
    expect(await at(600, 60)).toBe(0);
    await page.evaluate(() => { window.elTest.el.page = 3; }); await page.waitForTimeout(150);
    expect(await at(200, 60)).toBe(3);
    expect(await at(600, 60)).toBe(4);
  });
}

test('a tap on a link reaches it, a drag from it turns', async ({ page }) => {
  await open(page);
  const { link } = await places(page, 0);
  await page.mouse.click(link.x, link.y);
  expect(await page.evaluate(() => window.elTest.clicks)).toEqual(['#ff0000']);
  await page.mouse.move(link.x, link.y); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(link.x - i * 20, link.y); }
  await page.mouse.up(); await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});

test('select: a mouse drag selects text', async ({ page }) => {
  await open(page, '?interaction=select');
  const { line } = await places(page, 0);
  await page.mouse.move(line.x, line.y); await page.mouse.down(); await page.mouse.move(line.right, line.y, { steps: 10 }); await page.mouse.up();
  expect(await page.evaluate(() => getSelection()!.toString())).toContain('ords on'); // from 20 px into the line
  expect(await page.evaluate(() => window.elTest.log)).toEqual([]);
});

test('turn: a mouse drag over text turns and selects nothing', async ({ page }) => {
  await open(page);
  const { line } = await places(page, 0);
  await page.mouse.move(line.right, line.y); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(line.right - i * 25, line.y); }
  await page.mouse.up(); await turning(page);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});

test('read: a slow finger along a line does not turn, a flick does', async ({ page }) => {
  await open(page, '?interaction=read');
  const { line } = await places(page, 0);
  await finger(page, [line.inside, line.y], [line.x, line.y], 1500);
  expect(await page.evaluate(() => window.elTest.log)).toEqual([]);
  await finger(page, [line.inside, line.y], [line.inside - 600, line.y], 200);
  await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});

test('interaction from an attribute', async ({ page }) => {
  await open(page, '?interaction=read');
  expect(await page.evaluate(() => window.elTest.el.interaction)).toBe('read');
  await page.evaluate(() => window.elTest.el.setAttribute('interaction', 'nonsense'));
  expect(await page.evaluate(() => window.elTest.el.interaction)).toBe('read');
});

test('mode change mid-turn', async ({ page }) => {
  await open(page);
  const { line } = await places(page, 0);
  await page.mouse.move(line.right, line.y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { await page.waitForTimeout(8); await page.mouse.move(line.right - i * 20, line.y); }
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true);
  await page.evaluate(() => { window.elTest.el.interaction = 'select'; });
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(false);
  expect(await page.evaluate(() => window.elTest.log)).toContain('turnend {"direction":"forward","leaf":0,"turned":false}');
  await page.mouse.move(line.x - 100, line.y); await page.mouse.up();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
  // From here a drag over the line selects.
  await page.mouse.move(line.x, line.y); await page.mouse.down(); await page.mouse.move(line.inside, line.y, { steps: 8 }); await page.mouse.up();
  expect(await page.evaluate(() => getSelection()!.toString())).toContain('ords');
});

test('a waiting touch is dropped by a mode change', async ({ page }) => {
  await open(page);
  const { link } = await places(page, 0);
  await page.mouse.move(link.x, link.y); await page.mouse.down();
  await page.evaluate(() => { window.elTest.el.interaction = 'select'; });
  for (let i = 1; i <= 20; i++) { await page.waitForTimeout(8); await page.mouse.move(link.x - i * 25, link.y); }
  await page.mouse.up(); await page.waitForTimeout(200);
  expect(await page.evaluate(() => [window.elTest.el.turning, window.elTest.el.page])).toEqual([false, 0]);
  await page.mouse.click(link.x, link.y);
  expect(await page.evaluate(() => window.elTest.clicks)).toEqual(['#ff0000']);
});

test('leaving select clears a selection in the book', async ({ page }) => {
  await open(page, '?interaction=select');
  const { line } = await places(page, 0);
  await page.mouse.move(line.x, line.y); await page.mouse.down(); await page.mouse.move(line.inside, line.y, { steps: 8 }); await page.mouse.up();
  expect(await page.evaluate(() => getSelection()!.toString())).not.toBe('');
  await page.evaluate(() => { window.elTest.el.interaction = 'turn'; });
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
});

/** Selects the first line of page 0 with the mouse (select mode). */
async function selectLine(page: Page) {
  const { line } = await places(page, 0);
  await page.mouse.move(line.x, line.y); await page.mouse.down(); await page.mouse.move(line.inside, line.y, { steps: 8 }); await page.mouse.up();
  return line;
}
/** How many pixels with some blue the book draws inside a client rect (drawn now, read in the same task). */
const blue = (page: Page, r: { x: number; y: number; width: number; height: number }) => page.evaluate(rect => {
  const el = window.elTest.el, c = el.shadowRoot!.querySelector('canvas')!, gl = c.getContext('webgl2')!, cr = c.getBoundingClientRect(), dpr = devicePixelRatio;
  (el as unknown as { perspective: number }).perspective = (el as unknown as { perspective: number }).perspective; // draw now
  const x = Math.round((rect.x - cr.left) * dpr), w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr), y = c.height - Math.round((rect.y - cr.top) * dpr) - h;
  const px = new Uint8Array(w * h * 4); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  // Page 0 is pure red and its text black: neither has any blue; the highlight does.
  let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 2] > 40) n++; return n;
}, r);

test('a selection is visible on the HTML-in-Canvas path', async ({ page }) => {
  await open(page, '?interaction=select');
  const line = await selectLine(page);
  // Page 0 is red: the selected words show blue over it.
  await expect.poll(() => blue(page, { x: line.x + 10, y: line.y - 10, width: 100, height: 20 })).toBeGreaterThan(200);
});

test('the highlight hides during a turn and returns', async ({ page }) => {
  await open(page, '?interaction=select');
  const line = await selectLine(page);
  const area = { x: line.x + 10, y: line.y - 10, width: 100, height: 20 };
  await expect.poll(() => blue(page, area)).toBeGreaterThan(200);
  // From the blank margin, a little way and back: the leaf returns.
  await page.mouse.move(795, 300); await page.mouse.down();
  for (let i = 1; i <= 5; i++) { await page.waitForTimeout(16); await page.mouse.move(795 - i * 10, 300); }
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true);
  await page.mouse.up(); await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
  await expect.poll(() => blue(page, area)).toBeGreaterThan(200);
});

test('a selection on a page turned away is cleared', async ({ page }) => {
  await open(page, '?interaction=select');
  await selectLine(page);
  expect(await page.evaluate(() => getSelection()!.rangeCount)).toBe(1);
  await page.mouse.move(795, 300); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(795 - i * 40, 300); }
  await page.mouse.up(); await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
});

for (const where of ['nested', 'tabwrap']) {
  test(`read: a slow finger along a line does not turn (${where === 'nested' ? 'in another shadow root' : 'under an ancestor with a tabindex'})`, async ({ page }) => {
    await open(page, `?interaction=read&${where}`);
    const { line } = await places(page, 0);
    await finger(page, [line.inside, line.y], [line.x, line.y], 1500);
    expect(await page.evaluate(() => window.elTest.log)).toEqual([]);
  });
}

test('select all: hidden pages leave no highlight on the open ones', async ({ page }) => {
  await open(page, '?interaction=select');
  await page.evaluate(async () => {
    const pages = window.elTest.el.querySelectorAll('le-pli-page');
    // A hidden page with a long first line: laid out where the left page is drawn.
    pages[4].querySelector('p')!.textContent = 'A much longer line of words, far wider than the others';
    window.elTest.el.page = 1; await new Promise(r => setTimeout(r, 300));
    getSelection()!.selectAllChildren(window.elTest.el); await new Promise(r => setTimeout(r, 100));
  });
  // The left page (page 1) has text only up to about x 250: beyond it, at the line's height, nothing is selected.
  expect(await blue(page, { x: 300, y: 50, width: 80, height: 30 })).toBe(0);
  // Its own words are highlighted.
  expect(await blue(page, { x: 40, y: 50, width: 100, height: 30 })).toBeGreaterThan(100);
});

test('a selection elsewhere in the page costs the book nothing', async ({ page }) => {
  await open(page, '?interaction=select');
  const calls = await page.evaluate(async () => {
    const c = window.elTest.el.shadowRoot!.querySelector('canvas')! as HTMLCanvasElement & { updateElementGeometry?: (...a: unknown[]) => void };
    let n = 0; const orig = c.updateElementGeometry?.bind(c); c.updateElementGeometry = (...a: unknown[]) => { n++; orig?.(...a); };
    const field = document.getElementById('field') as HTMLInputElement; field.focus();
    for (let i = 0; i < 5; i++) { field.setSelectionRange(i, i + 3); await new Promise(r => setTimeout(r, 20)); }
    getSelection()!.selectAllChildren(document.querySelector('#plain p')!); await new Promise(r => setTimeout(r, 50));
    return n;
  });
  expect(calls).toBe(0);
});

for (const mode of ['turn', 'read', 'select']) {
  test(`${mode}: with tap-to-turn, a click turns the page, on text too unless text is to be selected`, async ({ page }) => {
    await open(page, `?interaction=${mode}&tap`);
    const { line, page: p } = await places(page, 0);
    await page.mouse.click(line.inside, line.y); await turning(page);
    expect(await page.evaluate(() => window.elTest.el.page)).toBe(mode === 'select' ? 0 : 1);
    await page.evaluate(() => { window.elTest.el.page = 0; });
    await page.mouse.click(p.left + p.width / 2, p.bottom - 60); await turning(page);
    expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
    // The left page now: a click on its blank space turns back.
    const left = (await places(page, 1)).page;
    await page.mouse.click(left.left + left.width / 2, left.bottom - 60); await turning(page);
    expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
  });
}

test('without tap-to-turn a click on blank space turns nothing', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.elTest.el.tapToTurn)).toBe(false);
  const { page: p } = await places(page, 0);
  await page.mouse.click(p.left + p.width / 2, p.bottom - 60); await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
  // The attribute turns it on, and off again.
  await page.evaluate(() => window.elTest.el.setAttribute('tap-to-turn', ''));
  expect(await page.evaluate(() => window.elTest.el.tapToTurn)).toBe(true);
  await page.evaluate(() => window.elTest.el.removeAttribute('tap-to-turn'));
  expect(await page.evaluate(() => window.elTest.el.tapToTurn)).toBe(false);
});

test('select: a drag from blank space turns', async ({ page }) => {
  await open(page, '?interaction=select');
  const { page: p } = await places(page, 0);
  await finger(page, [p.left + p.width / 2, p.bottom - 60], [p.left - 300, p.bottom - 60], 300, 'mouse');
  await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
});

test('next() and prev() turn as a hand would', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.elTest.el.prev())).toBe(false);
  expect(await page.evaluate(() => window.elTest.el.next())).toBe(true);
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true);
  await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(await page.evaluate(() => window.elTest.el.prev())).toBe(true);
  await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
});

test('select, single page: a mouse drag from beside the page turns and selects nothing', async ({ page }) => {
  await open(page, '?single&page=2&interaction=select');
  const p = (await places(page, 2)).page;
  expect(p.left).toBeGreaterThan(60); // room beside the page
  const drag = async (x0: number, x1: number) => {
    await page.mouse.move(x0, p.top + 200); await page.mouse.down();
    for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(x0 + ((x1 - x0) * i) / 30, p.top + 200); }
    await page.mouse.up(); await turning(page);
  };
  await drag(p.left - 40, p.right + 100); // from the left: back
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
  const q = (await places(page, 1)).page;
  await drag(q.right + 40, q.left - 100); // from the right: forward
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(2);
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
});

test('select: a drag from text at the very edge of the page selects', async ({ page }) => {
  await open(page, '?interaction=select');
  await page.evaluate(() => { const p = window.elTest.el.querySelector('le-pli-page p') as HTMLElement; p.style.margin = '40px 0 0 0'; p.style.textAlign = 'right'; });
  await page.waitForTimeout(200);
  const { line } = await places(page, 0);
  const pg = (await places(page, 0)).page;
  // The line now ends at the page's right edge.
  await page.mouse.move(pg.right - 8, line.y); await page.mouse.down(); await page.mouse.move(pg.right - 200, line.y, { steps: 10 }); await page.mouse.up();
  expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(3);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
});

test('a page let go is caught by the next press and brought back', async ({ page }) => {
  await open(page);
  await page.mouse.move(790, 300); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.waitForTimeout(8); await page.mouse.move(790 - i * 18, 300); }
  await page.mouse.up();
  expect(await page.evaluate(() => window.elTest.el.turning)).toBe(true);
  await page.mouse.move(380, 300); await page.mouse.down(); // still in the air: caught
  for (let i = 1; i <= 30; i++) { await page.waitForTimeout(8); await page.mouse.move(380 + i * 13, 300); }
  await page.mouse.up(); await turning(page);
  expect(await page.evaluate(() => window.elTest.el.page)).toBe(0);
  const starts = await page.evaluate(() => window.elTest.log.filter(l => l.startsWith('turnstart')).length);
  expect(starts).toBe(1);
});

test('one page: click after click in the middle of the page turns on, and never gets stuck', async ({ page }) => {
  await open(page, '?single&tap');
  await page.evaluate(() => { window.elTest.el.setAttribute('opening', '105'); });
  const p = (await places(page, 0)).page, y = p.top + 300;
  // A turn that starts as the finger lifts has to be drawn too: it was not, and the book stood still from then on.
  for (let i = 0; i < 3; i++) await page.mouse.click(p.left + p.width / 2, y);
  await turning(page); expect(await page.evaluate(() => window.elTest.el.page)).toBe(3);
  for (let i = 0; i < 2; i++) await page.mouse.click(p.left + p.width * 0.1, y);
  await turning(page); expect(await page.evaluate(() => window.elTest.el.page)).toBe(1);
});
