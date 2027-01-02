import { test, expect, type Page } from '@playwright/test';
import { gotoHome, SITE } from '../helpers/site';

const book = (page: Page) => page.locator('[data-hero-book] le-pli');
const pageOf = (page: Page) => book(page).evaluate((el: any) => el.page as number);
/** The book is live: the element is upgraded and has read its pages. */
const ready = (page: Page) => expect.poll(() => book(page).evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(2);

/** The story has been cut to pages and they have stopped changing. */
async function storyReady(page: Page): Promise<void> {
  await ready(page);
  let last = -1;
  await expect.poll(async () => {
    const now = await page.locator('[data-hero-book] le-pli-page.story-page').count();
    const still = now === last && now > 1;
    last = now;
    return still;
  }, { intervals: [500], timeout: 20000 }).toBe(true);
}

test('the hero book is the story, in the library\'s own hard cover, with page numbers', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await storyReady(page);
  const ours = page.locator('[data-hero-book] le-pli-page.story-page');
  const count = await ours.count();
  expect(count).toBeGreaterThanOrEqual(6);
  // The cover and its endpapers are pages the library adds, two at each end, and a blank one if ours are odd.
  expect(await book(page).evaluate((el: any) => el.pageCount)).toBe(count + 4 + (count % 2));
  await expect(page.locator('[data-hero-book] .le-pli-cover-front')).toContainText('le-pli');
  expect(await book(page).evaluate((el) => el.hasAttribute('page-numbers') && el.hasAttribute('scroll-through'))).toBe(true);
  await expect(ours.first().locator('h3')).toHaveText('A queue, two phones');
});

test('no page of the story overflows, and every picture is there', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await storyReady(page);
  const ours = page.locator('[data-hero-book] le-pli-page.story-page');
  expect(await ours.evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length)).toBe(0);
  const imgs = page.locator('[data-hero-book] le-pli-page.story-page img');
  expect(await imgs.count()).toBe(5);
  await expect.poll(() => imgs.evaluateAll((els) => els.every((e) => (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
  for (const alt of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('alt')))) expect(alt!.length).toBeGreaterThan(10);
  // The author's own drawing is one of them.
  expect(await imgs.evaluateAll((els) => els.some((e) => (e as HTMLImageElement).src.endsWith('/story/sketch.jpg')))).toBe(true);
});

test('a heading is never left at the foot of a page', async ({ page }) => {
  for (const width of [1360, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoHome(page);
    await storyReady(page);
    const stranded = await page.locator('[data-hero-book] le-pli-page.story-page').evaluateAll((els) =>
      els.filter((e) => e.children.length > 1 && e.lastElementChild!.localName === 'h3').length);
    expect(stranded, `at ${width}px`).toBe(0);
  }
});

test('the story is told whole, in order, whatever the size of the pages', async ({ page }) => {
  const read = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoHome(page);
    await storyReady(page);
    const ours = page.locator('[data-hero-book] le-pli-page.story-page');
    return {
      pages: await ours.count(),
      blocks: await ours.evaluateAll((els) =>
        els.flatMap((e) => [...e.children].map((c) => (c.localName === 'figure' ? c.querySelector('img')!.getAttribute('src') : c.textContent)))),
    };
  };
  const wide = await read(1360), phone = await read(390);
  expect(phone.blocks).toEqual(wide.blocks);
  expect(wide.blocks[0]).toBe('A queue, two phones');
  expect(wide.blocks[wide.blocks.length - 1]).toBe('Turn the page.');
  // A phone's page is small and its type does not shrink with it: the story takes at least as many pages.
  expect(phone.pages).toBeGreaterThanOrEqual(wide.pages);
});

test('the Russian book tells it in Russian', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await storyReady(page);
  await expect(page.locator('[data-hero-book] le-pli-page.story-page').first().locator('h3')).toHaveText('Очередь и два телефона');
});

test('the book turns by itself', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  const before = await pageOf(page);
  await page.clock.runFor(9000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(before);
});

test('touching the book stops it, and it resumes after ten seconds', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  // On the desk around the book, where a press on the book bubbles to: a press on a page itself would also start a drag.
  await page.locator('[data-hero-book] .desk').dispatchEvent('pointerdown');
  await page.locator('[data-hero-book] .desk').dispatchEvent('pointerup');
  const held = await pageOf(page);
  await page.clock.runFor(8000);
  expect(await pageOf(page)).toBe(held);
  await page.clock.runFor(12000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});

test('pause stays paused', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  await page.locator('[data-auto-turn]').click();
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
  const held = await pageOf(page);
  await page.clock.runFor(30000);
  expect(await pageOf(page)).toBe(held);
});

test('with reduced motion the book waits for Play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
  const held = await pageOf(page);
  await page.clock.runFor(20000);
  expect(await pageOf(page)).toBe(held);
  await page.locator('[data-auto-turn]').click();
  await page.clock.runFor(9000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});

test('if the library cannot start, the pages are still readable', async ({ page }) => {
  // Only the library's own modules; the checkout folder is also called le-pli, so match on packages/.
  await page.route('**/packages/le-pli*/**', (r) => r.abort());
  await gotoHome(page);
  // The one served page, which holds the whole story.
  await expect(page.locator('[data-hero-book] le-pli-page').first()).toBeVisible();
  await expect(page.locator('[data-hero-book]')).toContainText('A queue, two phones');
  await expect(page.locator('[data-install-command]')).toBeVisible();
});

test('on a phone the book is one page, leaves gutters and room to scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHome(page);
  await ready(page);
  await expect.poll(() => book(page).evaluate((el: any) => el.display)).toBe('single');
  // The page itself, without the room the book keeps around it for a lifted sheet.
  const box = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect();
    const [block, inline] = getComputedStyle(el).getPropertyValue('--le-pli-room').trim().split(/\s+/).map(parseFloat);
    return { x: host.x + inline, width: host.width - 2 * inline, height: host.height - 2 * block };
  });
  expect(box.x).toBeGreaterThanOrEqual(20);
  expect(390 - (box.x + box.width)).toBeGreaterThanOrEqual(20);
  expect(box.height).toBeLessThanOrEqual((844 * 2) / 3);
});

test('on a wide screen the book is a spread', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  await expect.poll(() => book(page).evaluate((el: any) => el.display)).toBe('spread');
});

test('the hero book has room around its pages for a lifted sheet', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const room = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect(), first = el.querySelector('le-pli-page')!.getBoundingClientRect();
    return { block: (host.height - first.height) / 2, inline: (host.width - 2 * first.width) / 2, page: first.width };
  });
  expect(room.block).toBeGreaterThanOrEqual(120);
  expect(room.inline).toBeGreaterThanOrEqual(160);
  expect(room.page).toBeGreaterThanOrEqual(380); // and the pages did not shrink to pay for it
});

test('the room around the hero book does not push the page apart', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const gaps = await page.evaluate(() => {
    const b = document.querySelector('[data-hero-book] le-pli')!, host = b.getBoundingClientRect();
    const first = b.querySelector('le-pli-page')!.getBoundingClientRect();
    const pagesTop = host.top + (host.height - first.height) / 2, pagesBottom = pagesTop + first.height;
    return {
      above: pagesTop - document.querySelector('.lead')!.getBoundingClientRect().bottom,
      below: document.querySelector('[data-auto-turn]')!.getBoundingClientRect().top - pagesBottom,
    };
  });
  expect(gaps.above).toBeGreaterThan(10);
  expect(gaps.above).toBeLessThan(70);
  expect(gaps.below).toBeGreaterThan(10);
  expect(gaps.below).toBeLessThan(70);
});

test('what sits around the book stays on top of its room and can be used', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await ready(page);
  const tops = await page.evaluate(() => ['[data-auto-turn]', '[data-framework="react"]', '.lead'].map((sel) => {
    const el = document.querySelector(sel)!;
    el.scrollIntoView({ block: 'center' }); // elementFromPoint sees only what is on screen
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el)) && hit.localName !== 'le-pli';
  }));
  expect(tops).toEqual([true, true, true]);
});

// ---- the book starts closed, in the middle, and opens by itself ----

test('the hero book starts closed, lying in the middle of its place', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.clock.install(); // nothing turns until the clock is run
  await gotoHome(page);
  await ready(page);
  expect(await pageOf(page)).toBe(0);
  await expect.poll(async () => {
    const host = (await book(page).boundingBox())!;
    const cover = (await page.locator('[data-hero-book] .le-pli-cover-front').boundingBox())!;
    return Math.abs(cover.x + cover.width / 2 - (host.x + host.width / 2));
  }).toBeLessThan(6);
});

test('then it opens by itself', async ({ page }) => {
  await page.clock.install();
  await gotoHome(page);
  await ready(page);
  expect(await pageOf(page)).toBe(0);
  await page.clock.runFor(9000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(0);
});

test('before the book is live its place holds a closed cover, not a spread', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  // Hold the library back, so the page stays as it is served.
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route('**/packages/le-pli*/**', async (r) => { await held; await r.continue(); });
  // Not waiting for the load event: the held library is part of it.
  await page.goto(SITE + '/', { waitUntil: 'commit' });
  await expect(page.locator('[data-hero-book] le-pli')).toBeVisible();
  const frame = page.locator('[data-hero-book]');
  await expect(frame).toHaveClass(/flat-cover/);
  await expect(page.locator('[data-hero-book] le-pli-page.story-page').first()).toBeHidden();
  const stand = await book(page).evaluate((el) => {
    const host = el.getBoundingClientRect(), cover = getComputedStyle(el, '::before');
    return { tall: host.height, title: cover.content, ground: cover.backgroundColor };
  });
  expect(stand.tall).toBeGreaterThan(300);
  expect(stand.title).toContain('le-pli');
  expect(stand.ground).toBe('rgb(168, 64, 31)');
  release();
  await ready(page);
  await expect(frame).not.toHaveClass(/flat/);
});

test('the book takes the same room before and after it goes live', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route('**/packages/le-pli*/**', async (r) => { await held; await r.continue(); });
  // Not waiting for the load event: the held library is part of it.
  await page.goto(SITE + '/', { waitUntil: 'commit' });
  await expect(page.locator('[data-hero-book] le-pli')).toBeVisible();
  const before = (await book(page).boundingBox())!;
  release();
  await ready(page);
  const after = (await book(page).boundingBox())!;
  expect(Math.abs(after.height - before.height)).toBeLessThan(3);
  expect(Math.abs(after.y - before.y)).toBeLessThan(3);
});

// ---- type follows the page; pictures have sizes of their own ----

for (const [width, height] of [[1024, 768], [1360, 900], [1920, 1080]] as const) {
  test(`the first page holds the heading, two paragraphs and the first picture (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await gotoHome(page);
    await storyReady(page);
    const first = page.locator('[data-hero-book] le-pli-page.story-page').first();
    expect(await first.evaluate((el) => [...el.children].map((c) => c.localName))).toEqual(['h3', 'p', 'p', 'figure']);
    await expect(first.locator('img')).toHaveAttribute('src', '/story/phones.svg');
    expect(await first.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  });
}

test('the type is sized from the page, so a line holds about the same at any size', async ({ page }) => {
  const measure = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await gotoHome(page);
    await storyReady(page);
    return page.locator('[data-hero-book] le-pli-page.story-page').first().evaluate((el) => {
      const size = parseFloat(getComputedStyle(el).fontSize);
      return { size, ratio: el.clientWidth / size };
    });
  };
  const small = await measure(1024, 768), large = await measure(1920, 1080);
  expect(large.size).toBeGreaterThan(small.size);
  expect(Math.abs(large.ratio - small.ratio)).toBeLessThan(1.5);
});

test('each picture has a size of its own, and none is wider than the text', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  await storyReady(page);
  const sizes = await page.locator('[data-hero-book] le-pli-page.story-page img').evaluateAll((els) =>
    els.map((img) => {
      const page = img.closest('le-pli-page')!, style = getComputedStyle(page);
      const text = page.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { src: img.getAttribute('src')!.split('/').pop()!, share: Math.round(((img as HTMLElement).offsetHeight / page.clientHeight) * 100), fits: (img as HTMLElement).offsetWidth <= text + 1 };
    }));
  expect(sizes.every((s) => s.fits)).toBe(true);
  const share = Object.fromEntries(sizes.map((s) => [s.src, s.share]));
  expect(share['phones.svg']).toBeLessThan(35);
  expect(share['sketch.jpg']).toBeGreaterThan(55);
  expect(new Set(sizes.map((s) => s.share)).size).toBeGreaterThanOrEqual(3);
});

// A page that turns is shown as a picture of itself, drawn on a sheet as wide as one page. A media query in the
// page's styles is asked there about that sheet, not about the window: the picture then differs from the page.
for (const path of ['/', '/examples/spread/', '/examples/covers/', '/lab/']) {
  test(`${path}: no media query styles the pages of a live book`, async ({ page }) => {
    await page.goto(SITE + path);
    await expect(page.locator('.book-frame:not(.flat) le-pli').first()).toBeAttached({ timeout: 20000 });
    await page.waitForTimeout(500);
    const found = await page.evaluate(() => {
      const pages = [...document.querySelectorAll('.book-frame:not(.flat) le-pli-page')];
      const out: string[] = [];
      const walk = (rules: CSSRuleList, inMedia: string | null): void => {
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule) walk(rule.cssRules, rule.conditionText);
          else if (rule instanceof CSSStyleRule) {
            if (inMedia && !/prefers-/.test(inMedia) && pages.some((p) => { try { return p.matches(rule.selectorText) || !!p.querySelector(rule.selectorText); } catch { return false; } })) out.push(`@media ${inMedia} { ${rule.selectorText} }`);
            walk(rule.cssRules, inMedia);
          } else if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules, inMedia);
        }
      };
      for (const sheet of document.styleSheets) { try { walk(sheet.cssRules, null); } catch { /* another origin's */ } }
      return out;
    });
    expect(found).toEqual([]);
  });
}

test('the story keeps narrower margins on a phone, and the wide ones elsewhere', async ({ page }) => {
  const margin = async () => {
    await gotoHome(page);
    await expect(page.locator('[data-hero-book]:not(.flat)')).toBeAttached({ timeout: 20000 });
    await expect.poll(() => page.locator('[data-hero-book] le-pli-page.story-page').count()).toBeGreaterThan(3);
    return page.locator('[data-hero-book] le-pli-page.story-page').nth(1).evaluate((p) => { const s = getComputedStyle(p); return Math.round((parseFloat(s.paddingLeft) / parseFloat(s.fontSize)) * 10) / 10; });
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await margin()).toBe(2.8);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await margin()).toBe(2.2);
});

// A phone or a tablet may draw text larger than the styles say (Android's font size, text inflation). The picture
// of a page that turns is not drawn so: the text would jump in size when a page is taken.
for (const path of ['/', '/lab/', '/examples/spread/']) {
  test(`${path}: the browser is told not to resize the text of a book's pages`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'desktop WebKit does not have the property: only the one on phones does');
    await page.goto(SITE + path);
    await expect(page.locator('.book-frame:not(.flat) le-pli').first()).toBeAttached({ timeout: 20000 });
    const adjust = await page.locator('.book-frame le-pli-page').first().evaluate((p) => { const s = getComputedStyle(p) as any; return s.textSizeAdjust ?? s.webkitTextSizeAdjust; });
    expect(adjust).toBe('100%');
  });
}
