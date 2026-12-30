# Site, part 2: examples — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An examples gallery and six example pages, each a working `<le-pli>` book shown beside the exact source that makes it, and live books in the home page's capability cards.

**Architecture:** Each example is a folder holding the book's markup and its CSS as plain files. The site renders those files into the page and prints the same files as the source panel, so what is shown is what runs. One shared module decides whether a book can be live (WebGL2 present, library loaded) and every book on the site, the hero included, goes through it. The EPUB example parses a file in the browser with a small reader written for the site and builds pages from text only.

**Tech Stack:** Astro 6, TypeScript, `le-pli-element`, JSZip (EPUB is a zip), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-site-design.md`. Part 1's plan, for the conventions this one continues: `docs/superpowers/plans/2026-12-29-site-foundation-and-home.md`.

**This is part 2 of 4.** Nothing is launched from it.

## Decisions made in this plan

The spec leaves these open; they are settled here so the work can proceed, and the author can overrule any of them before execution.

- **Example books are written for the site**, not taken from the stand's generated pages. Their content is short placeholder text and drawn pictures.
- **The content inside example books is English only.** It is shown as source code, and code is not translated. Everything around the book (titles, descriptions, labels) is in both languages.
- **Six examples, not seven.** The spec lists "plain HTML of any kind (a menu, a catalogue)" as its own example; part 1 put it in one card with the album. It stays there: the album example ends with two pages of ordinary markup, a menu and a price table, to show that a page is any HTML.
- **Pictures in the album are SVG files drawn for the site** and committed under `site/public/examples/album/`. No photographs, no outside image hosts: the fallback capture cannot read cross-origin images.
- **The EPUB example ships a tiny sample EPUB made for the site** (three short chapters of original text) and also accepts the visitor's own file, read in the browser and sent nowhere.
- **The EPUB reader takes text only**: headings and paragraphs, as text. No markup, styles, images or scripts from the file ever reach the page.
- **Pages are cut at paragraph boundaries.** A paragraph that is taller than a page is put on a page of its own and clipped. Splitting inside a paragraph is not attempted.
- **Capability cards on the home page are live only for a mouse** (`(hover: hover) and (pointer: fine)`). On touch screens they stay drawings: six small books in a scrolling page would be six places where scrolling gets stuck, until the library lets vertical gestures through.

## Global Constraints

- Work on a branch named `site-examples`, in its own worktree, cut from `site` (part 1, pull request leechy/le-pli#1). If `site` has been merged, cut from the branch it was merged into.
- Commits are authored as `leechy <andrey@lechev.me>`.
- Nothing under `packages/` or `stand/` changes.
- All of part 1's Global Constraints still hold: the fifteen colour tokens, the colour roles, logical CSS properties only, 44 px touch targets, the 700 px phone breakpoint, self-hosted fonts, strings through `t()`, languages from `locales.json`.
- Fonts and colours of a book page are set on the page element itself. A captured page does not see styles inherited from `<body>` or from ancestors outside the page (README, "Known limits").
- Example slugs are fixed by part 1 and are, in order: `spread`, `single`, `covers`, `backgrounds`, `album`, `parser`.
- Every example page exists at `/examples/<slug>/` and `/ru/examples/<slug>/`.
- Run Playwright with `--workers=4` or fewer. On this machine the library's drag tests time out when the full suite runs at default parallelism.
- Site tests: `npx playwright test tests/site`. The dev server is `http://127.0.0.1:5191`.

## Review Focus

1. **A visitor's file that is not an EPUB, is damaged, or is huge.** The page says so in words and keeps showing the sample book; nothing throws. Test in Task 6.
2. **An EPUB that carries scripts, event handlers or odd markup.** None of it is executed or inserted. Test in Task 6.
3. **No WebGL2 on an example page.** Every page of the book is readable as flat HTML, not only the first spread, and the source panel still works. Test in Task 2.
4. **The source panel drifting from the running book.** It cannot: both come from the same files. A test compares them. Test in Task 2.
5. **Many books on one page.** Seven WebGL contexts on the home page. Card books are created only when their card is on screen and are torn down when it leaves. Test in Task 7.

---

## File structure

```
site/src/
  lib/live-book.ts            can a book be live; load the library once
  lib/epub.ts                 read an EPUB: title and chapters, text only
  lib/paginate.ts             cut blocks of text into pages
  styles/book.css             the flat (not live) look of any book
  data/examples.ts            the six examples: slug, attributes, strings
  examples/<slug>/book.html   the book's markup: its <le-pli-page> children
  examples/<slug>/book.css    the book's own page styles
  components/ExampleBook.astro    renders an example's files as a live book
  components/SourcePanel.astro    prints the same files as source
  components/ExamplePage.astro    the shared body of an example page
  components/ExamplesIndex.astro  the shared body of the gallery
  components/EpubReader.astro     the parser example's extra controls
  components/CardBook.astro       a small live book for a capability card
  pages/examples/index.astro, pages/examples/[slug].astro
  pages/ru/examples/index.astro, pages/ru/examples/[slug].astro
  pages/404.astro
site/public/examples/album/*.svg
site/public/examples/parser/sample.epub
site/tools/make-sample-epub.mjs   builds sample.epub from text in the script
tests/site/examples.spec.ts, epub.spec.ts, cards.spec.ts
```

---

### Task 1: One way for a book to be live

Part 1 put the "can it run" check and the flat fallback inside the hero. Every example needs the same, so it moves out first, with the hero's tests as the proof nothing changed.

**Files:**
- Create: `site/src/lib/live-book.ts`, `site/src/styles/book.css`
- Modify: `site/src/components/HeroBook.astro`, `site/src/layouts/Base.astro` (import `book.css`)
- Test: `tests/site/live-book.spec.ts`; existing `tests/site/hero.spec.ts` and `tests/site/review.spec.ts` must stay green unchanged

**Interfaces:**
- Produces:
  - `canDraw(): boolean` — WebGL2 is available.
  - `loadLibrary(): Promise<boolean>` — resolves `true` once `le-pli-element/define` has registered the elements, `false` if WebGL2 is missing or the import fails. Memoised: one import per page however many books call it.
  - `makeLive(frame: HTMLElement): Promise<HTMLElement | null>` — `frame` is any element with class `book-frame flat` holding one `<le-pli>`. On success removes `flat` and resolves with the `<le-pli>`; otherwise resolves `null` and leaves the frame flat.
  - CSS in `book.css`: `.book-frame.flat le-pli` lays the pages out as plain blocks. Two variants, chosen by a class on the frame: `flat-spread` shows the current spread as two columns (the hero's look), `flat-all` shows every page in a wrapping grid of 3:4 boxes (examples, so that all content stays readable).

- [ ] **Step 1: Write the failing test**

```ts
test('one library import serves every book on the page', async ({ page }) => {
  const defines: string[] = [];
  page.on('request', (r) => { if (/le-pli-element\/src\/define/.test(r.url())) defines.push(r.url()); });
  await gotoHome(page);
  await expect.poll(() => page.locator('.book-frame:not(.flat)').count()).toBeGreaterThan(0);
  expect(defines.length).toBe(1);
});
test('the hero is a book-frame and goes live', async ({ page }) => {
  await gotoHome(page);
  await expect(page.locator('[data-hero-book].book-frame')).toHaveCount(1);
  await expect(page.locator('[data-hero-book].book-frame.flat')).toHaveCount(0);
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, no `.book-frame`.
- [ ] **Step 3: Write `live-book.ts`** to the interfaces above; move `canDraw` out of `HeroBook.astro`.
- [ ] **Step 4: Write `book.css`**; move the hero's `.flat` rules into it as the `flat-spread` variant. Add `flat-all`.
- [ ] **Step 5: Refactor `HeroBook.astro`** to `class="hero-book book-frame flat flat-spread"` and `makeLive(root)`.
- [ ] **Step 6: Run `npx playwright test tests/site --workers=4`.** Expected: all pass, including every hero and review test from part 1 without edits.
- [ ] **Step 7: Commit** — `refactor(site): one path for a book to go live`.

---

### Task 2: An example page, proved with the first example

**Files:**
- Create: `site/src/data/examples.ts`, `site/src/examples/spread/book.html`, `site/src/examples/spread/book.css`, `site/src/components/ExampleBook.astro`, `SourcePanel.astro`, `ExamplePage.astro`, `site/src/pages/examples/[slug].astro`, `site/src/pages/ru/examples/[slug].astro`, `site/src/pages/404.astro`
- Modify: `site/src/i18n/en.ts`, `ru.ts`
- Test: `tests/site/examples.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  interface Example {
    slug: string;
    /** Attributes of the <le-pli> itself, as written in the shown source. */
    attrs: Record<string, string>;
    titleKey: Key; leadKey: Key;
    /** Extra controls rendered under the book (only the parser example has one). */
    extra?: 'epub';
  }
  const examples: Example[];           // six entries, in slug order; this task fills in `spread`
  function exampleFiles(slug: string): { html: string; css: string };   // the two files, as text
  function exampleSource(example: Example): string;                    // the complete snippet a reader would copy
  ```
  `exampleSource` returns, in this order: the import line `import 'le-pli-element/define';`, a blank line, `<le-pli …attrs>`, the contents of `book.html` indented two spaces, `</le-pli>`, a blank line, `<style>`, the contents of `book.css`, `</style>`.
- `ExampleBook` renders `[data-example-book]` with classes `book-frame flat flat-all`, containing `<le-pli {...attrs}>` whose children are `book.html` inserted as HTML, plus a `<style>` holding `book.css`.
- `SourcePanel` renders `[data-source]` containing a `<pre>` with `exampleSource(example)` and a copy button `[data-copy]`.
- The files are read with Vite's `?raw` imports through `import.meta.glob('../examples/*/book.{html,css}', { query: '?raw', import: 'default', eager: true })`.

The first example, `spread`: `attrs` `{ display: 'spread', paper: 'book' }`; eight pages; each a heading and two short paragraphs about a book lying open; page fonts and colours set in `book.css` on `le-pli-page`.

- [ ] **Step 1: Write the failing tests**

```ts
const open = (page, slug, prefix = '') => page.goto(`${SITE}${prefix}/examples/${slug}/`);
const book = (page) => page.locator('[data-example-book] le-pli');

test('the spread example is a live book of eight pages', async ({ page }) => {
  await open(page, 'spread');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(8);
  expect(await book(page).evaluate((el: any) => el.display)).toBe('spread');
});
test('the source panel shows exactly what runs', async ({ page }) => {
  await open(page, 'spread');
  const shown = await page.locator('[data-source] pre').innerText();
  expect(shown).toContain(`import 'le-pli-element/define';`);
  expect(shown).toContain('<le-pli display="spread" paper="book">');
  // Every page in the running book appears in the shown source, in order.
  const running = await book(page).evaluate((el) => [...el.children].map((c) => c.textContent!.trim().slice(0, 40)));
  let at = 0;
  for (const text of running) { at = shown.indexOf(text, at); expect(at).toBeGreaterThan(-1); }
});
test('copy puts the source on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only in Playwright');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, 'spread');
  await page.locator('[data-copy]').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<le-pli display="spread"');
});
test('without WebGL2 every page of the example is readable', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as any).call(this, type, ...rest);
    } as any;
  });
  await open(page, 'spread');
  await page.waitForLoadState('networkidle');
  const pages = page.locator('[data-example-book] le-pli-page');
  await expect(pages).toHaveCount(8);
  for (let i = 0; i < 8; i++) await expect(pages.nth(i)).toBeVisible();
  await expect(page.locator('[data-source] pre')).toBeVisible();
});
test('the Russian page has Russian words around an unchanged book', async ({ page }) => {
  await open(page, 'spread', '/ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('h1')).toContainText('Разворот');
  const en = await (async () => { const p = await page.context().newPage(); await open(p, 'spread'); return p.locator('[data-source] pre').innerText(); })();
  expect(await page.locator('[data-source] pre').innerText()).toBe(en);
});
test('an unknown example is a 404 page with a way back', async ({ page }) => {
  const res = await page.goto(`${SITE}/examples/nope/`);
  expect(res!.status()).toBe(404);
  await expect(page.getByRole('link', { name: /examples/i }).first()).toBeVisible();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, the route does not exist.
- [ ] **Step 3: Write `examples.ts`** with the `spread` entry and the three functions.
- [ ] **Step 4: Write the `spread` files.**
- [ ] **Step 5: Write `ExampleBook.astro`, `SourcePanel.astro`, `ExamplePage.astro`.** Layout of the page: eyebrow "Example", `<h1>` (the example's title, Viaoda Libre), one lead paragraph, the book on its desk (the hero's desk treatment), then the source panel on `--code` with a heading "The whole example". The copy button is a neutral `.control`; after copying it reads "Copied" for two seconds.
- [ ] **Step 6: Write the two `[slug].astro` routes** with `getStaticPaths` over `examples`, and `404.astro` (title, one sentence, links to home and examples).
- [ ] **Step 7: Run the tests.** Expected: PASS.
- [ ] **Step 8: Commit** — `feat(site): example pages, with the spread example`.

---

### Task 3: The gallery, and getting around

**Files:**
- Create: `site/src/components/ExamplesIndex.astro`, `site/src/pages/examples/index.astro`, `site/src/pages/ru/examples/index.astro`
- Modify: `site/src/components/ExamplePage.astro` (previous / next), `site/src/components/CapabilityGrid.astro` (reuse on the gallery), strings
- Test: `tests/site/examples.spec.ts`

**Interfaces:**
- Consumes: `examples`, `capabilities` (part 1), `localePath`.
- Produces: the gallery lists `examples` in order using the capability cards; each example page ends with `a[data-prev]` and `a[data-next]`, absent at the ends.

- [ ] **Step 1: Write the failing tests**

```ts
test('the gallery lists the six examples in order', async ({ page }) => {
  await page.goto(`${SITE}/examples/`);
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(['spread', 'single', 'covers', 'backgrounds', 'album', 'parser'].map((s) => `/examples/${s}/`));
});
test('Examples is marked current in the header on gallery and example pages', async ({ page }) => {
  for (const path of ['/examples/', '/examples/spread/']) {
    await page.goto(SITE + path);
    await expect(page.locator('header a[data-nav][aria-current="page"]')).toHaveText('Examples');
  }
});
test('previous and next walk the examples', async ({ page }) => {
  await page.goto(`${SITE}/examples/spread/`);
  await expect(page.locator('a[data-prev]')).toHaveCount(0);
  await expect(page.locator('a[data-next]')).toHaveAttribute('href', '/examples/single/');
});
```

The third cannot pass until Task 4 adds `single`: mark it `test.fixme` here and remove the mark there.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write the gallery** (heading, one paragraph, the card grid) and the two routes.
- [ ] **Step 4: Add previous / next** to `ExamplePage.astro` as arrow links in the accent colour.
- [ ] **Step 5: Run the tests.** Expected: PASS, one `fixme`.
- [ ] **Step 6: Commit** — `feat(site): examples gallery`.

---

### Task 4: Single page, and covers with endpapers

**Files:**
- Create: `site/src/examples/single/book.{html,css}`, `site/src/examples/covers/book.{html,css}`
- Modify: `site/src/data/examples.ts`, strings
- Test: `tests/site/examples.spec.ts`

**Interfaces:**
- Consumes: Task 2's `Example` shape.
- `single`: `attrs` `{ display: 'single', paper: 'book' }`, six pages.
- `covers`: `attrs` `{ display: 'spread', paper: 'book' }`; ten pages: a `paper="hard"` front cover, a `pasted` endpaper, six inside pages, a `pasted` endpaper, a `paper="hard"` back cover. Read `packages/le-pli-element/src/le-pli-page.ts` for what `pasted` does before writing the markup.

- [ ] **Step 1: Write the failing tests**

```ts
test('the single example shows one page at a time', async ({ page }) => {
  await open(page, 'single');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(6);
  expect(await book(page).evaluate((el: any) => el.display)).toBe('single');
  expect(await page.locator('[data-source] pre').innerText()).toContain('display="single"');
});
test('the covers example has hard covers and pasted endpapers, and says so in its source', async ({ page }) => {
  await open(page, 'covers');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBeGreaterThan(2);
  const pages = page.locator('[data-example-book] le-pli-page');
  expect(await pages.first().getAttribute('paper')).toBe('hard');
  expect(await pages.last().getAttribute('paper')).toBe('hard');
  expect(await pages.nth(1).evaluate((el) => el.hasAttribute('pasted'))).toBe(true);
  const shown = await page.locator('[data-source] pre').innerText();
  expect(shown).toContain('paper="hard"');
  expect(shown).toContain('pasted');
});
test('next() turns a page in every example so far', async ({ page }) => {
  for (const slug of ['spread', 'single', 'covers']) {
    await open(page, slug);
    await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBeGreaterThan(1);
    const before = await book(page).evaluate((el: any) => el.page);
    await book(page).evaluate((el: any) => el.next());
    await expect.poll(() => book(page).evaluate((el: any) => el.page), { timeout: 15000 }).toBeGreaterThan(before);
  }
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write the two examples** and their entries. The cover is a cloth colour with a title in Viaoda Libre; endpapers carry a simple repeating CSS pattern.
- [ ] **Step 4: Remove the `fixme`** from Task 3.
- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Commit** — `feat(site): single-page and covers examples`.

---

### Task 5: Page backgrounds, and an album

**Files:**
- Create: `site/src/examples/backgrounds/book.{html,css}`, `site/src/examples/album/book.{html,css}`, `site/public/examples/album/01.svg` … `06.svg`
- Modify: `site/src/data/examples.ts`, strings
- Test: `tests/site/examples.spec.ts`

**Interfaces:**
- `backgrounds`: `attrs` `{ display: 'spread', paper: 'magazine' }`; eight pages showing, in turn: a flat colour, a two-colour gradient, a repeating CSS pattern, a full-bleed picture (one of the album SVGs as `background-image`), dark paper with light text.
- `album`: `attrs` `{ display: 'spread', paper: 'card', aspect: '4/3' }`; eight pages: a title page, five pages of pictures in different arrangements (one full page, two stacked, a grid of four, a picture with a caption), then two pages of ordinary markup: a menu as a definition list and a price list as a `<table>`. Pictures are `<img src="/examples/album/NN.svg" alt="…">` with real alt text.
- The six SVGs are simple abstract landscapes, 1200 × 900, drawn by hand in the palette of the site's fixed content colours (`#2E4A5A`, `#E9C46A`, `#7A8F7B`, `#C98B6B`, `#B9A27C`, `#A8401F`). No text, no embedded raster images, no scripts.

- [ ] **Step 1: Write the failing tests**

```ts
test('backgrounds: pages carry their own grounds, and one is a picture', async ({ page }) => {
  await open(page, 'backgrounds');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(8);
  const grounds = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) =>
    els.map((el) => { const s = getComputedStyle(el); return s.backgroundImage + '|' + s.backgroundColor; }));
  expect(new Set(grounds).size).toBeGreaterThanOrEqual(5);
  expect(grounds.some((g) => g.includes('/examples/album/'))).toBe(true);
});
test('album: every picture loads from this site and has alt text', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/examples/album/') && !r.ok()) failed.push(r.url()); });
  await open(page, 'album');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(8);
  const imgs = page.locator('[data-example-book] img');
  expect(await imgs.count()).toBeGreaterThanOrEqual(6);
  for (const alt of await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('alt')))) expect(alt!.length).toBeGreaterThan(3);
  expect(await imgs.evaluateAll((els) => els.every((e) => (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
  expect(failed).toEqual([]);
});
test('album: the last pages are ordinary markup, a list and a table', async ({ page }) => {
  await open(page, 'album');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(8);
  const pages = page.locator('[data-example-book] le-pli-page');
  await expect(pages.nth(6).locator('dl dt')).not.toHaveCount(0);
  await expect(pages.nth(7).locator('table tr')).not.toHaveCount(0);
});
test('album pages are wider than tall', async ({ page }) => {
  await open(page, 'album');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount)).toBe(8);
  expect(await book(page).evaluate((el: any) => el.aspect)).toBeCloseTo(4 / 3, 2);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Draw the six SVGs.**
- [ ] **Step 4: Write the two examples** and their entries.
- [ ] **Step 5: Look at both pages** in both themes at 1360 and 390 px wide, and turn a few pages by hand. Check the pictures survive the turn (they are captured into a texture). Report what you see.
- [ ] **Step 6: Run the tests.** Expected: PASS.
- [ ] **Step 7: Commit** — `feat(site): backgrounds and album examples`.

---

### Task 6: Bring your own parser — a book from an EPUB

**Files:**
- Create: `site/src/lib/epub.ts`, `site/src/lib/paginate.ts`, `site/src/components/EpubReader.astro`, `site/src/examples/parser/book.{html,css}`, `site/tools/make-sample-epub.mjs`, `site/public/examples/parser/sample.epub`
- Modify: `site/package.json` (dependency `jszip`; script `make:epub`), `site/src/data/examples.ts`, `site/src/components/ExamplePage.astro` (render the extra), strings
- Test: `tests/site/epub.spec.ts`, fixtures built inside the tests with JSZip

**Interfaces:**
- Produces:
  ```ts
  interface Block { kind: 'heading' | 'paragraph'; text: string }
  interface Chapter { title: string; blocks: Block[] }
  interface Epub { title: string; chapters: Chapter[] }
  class EpubError extends Error { reason: 'not-zip' | 'no-container' | 'no-package' | 'empty' | 'too-large' }
  function readEpub(data: ArrayBuffer): Promise<Epub>;
  /** Cuts blocks into pages. `measure` is an off-screen element the size of one page, styled as a page. */
  function paginate(blocks: Block[], measure: HTMLElement): Block[][];
  function renderPage(blocks: Block[], doc: Document): HTMLElement;   // a <le-pli-page> built with textContent only
  ```
- `readEpub`: rejects input over 20 MB with `too-large` before unzipping; reads `META-INF/container.xml`, the package file it names, the spine in order; parses each spine document with `DOMParser` as `application/xhtml+xml` (falling back to `text/html`); takes `h1`–`h3` as headings and `p` as paragraphs, **as `textContent`**, skipping empty ones; a chapter's title is its first heading, or "Chapter N". No element, attribute or string from the file is ever passed to `innerHTML`, `insertAdjacentHTML`, `setAttribute` or a URL.
- `paginate`: appends blocks to `measure` one at a time; when `measure.scrollHeight` exceeds `measure.clientHeight` the last block starts a new page; a block that overflows alone gets its own page. Returns at least one page for non-empty input.
- `EpubReader` renders, under the book: a file input labelled "Open your own EPUB" (`[data-epub-file]`, `accept=".epub,application/epub+zip"`), a line of status text (`[data-epub-status]`, `role="status"`), and a sentence saying the file is read in the browser and sent nowhere.
- The `parser` example: `attrs` `{ display: 'spread', paper: 'book' }`. Its `book.html` holds a single placeholder page ("Loading the sample book…"); on load the page script fetches `/examples/parser/sample.epub`, reads it, paginates it and replaces the book's children. Its shown source is not the placeholder: for this one example `exampleSource` returns a hand-written snippet (kept in `examples/parser/source.txt`) showing the three calls — read, paginate, append pages — because the interesting part is script, not markup.

- [ ] **Step 1: Write the failing tests**

```ts
// A helper in the spec builds EPUBs in memory with JSZip: makeEpub({ title, chapters: [[...html strings]] })

test('the sample book becomes pages', async ({ page }) => {
  await open(page, 'parser');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount), { timeout: 15000 }).toBeGreaterThan(3);
  await expect(page.locator('[data-epub-status]')).toContainText(/pages/i);
});
test('no page of the sample overflows', async ({ page }) => {
  await open(page, 'parser');
  await expect.poll(() => book(page).evaluate((el: any) => el.pageCount), { timeout: 15000 }).toBeGreaterThan(3);
  const over = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length);
  expect(over).toBe(0);
});
test('a visitor\'s own EPUB replaces the sample', async ({ page }) => {
  await open(page, 'parser');
  await page.locator('[data-epub-file]').setInputFiles({ name: 'mine.epub', mimeType: 'application/epub+zip',
    buffer: await makeEpub({ title: 'Mine', chapters: [['<h1>Alpha</h1><p>First words.</p>'], ['<h2>Beta</h2><p>More words.</p>']] }) });
  await expect(page.locator('[data-example-book]')).toContainText('First words.');
  await expect(page.locator('[data-example-book]')).toContainText('Beta');
});
test('markup and scripts in an EPUB never reach the page', async ({ page }) => {
  await open(page, 'parser');
  await page.evaluate(() => { (window as any).pwned = false; });
  await page.locator('[data-epub-file]').setInputFiles({ name: 'bad.epub', mimeType: 'application/epub+zip',
    buffer: await makeEpub({ title: 'Bad', chapters: [[
      '<h1 onclick="window.pwned=true">Title<img src="x" onerror="window.pwned=true"/></h1>',
      '<p>Safe text<script>window.pwned=true</script> <a href="javascript:window.pwned=true">link</a></p>',
    ]] }) });
  await expect(page.locator('[data-example-book]')).toContainText('Safe text');
  const inside = page.locator('[data-example-book] le-pli-page');
  expect(await inside.locator('script, img, a, [onclick], [onerror]').count()).toBe(0);
  expect(await page.evaluate(() => (window as any).pwned)).toBe(false);
});
for (const [name, buffer, words] of [
  ['not a zip', Buffer.from('hello'), /not an EPUB/i],
  ['a zip with no container', /* makeZip({ 'a.txt': 'x' }) */ null, /not an EPUB/i],
  ['an EPUB with no text', /* makeEpub({ title: 'Empty', chapters: [['<div/>']] }) */ null, /no text/i],
] as const) {
  test(`${name}: says so and keeps the sample`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await open(page, 'parser');
    await expect.poll(() => book(page).evaluate((el: any) => el.pageCount), { timeout: 15000 }).toBeGreaterThan(3);
    const before = await book(page).evaluate((el: any) => el.pageCount);
    await page.locator('[data-epub-file]').setInputFiles({ name: 'x.epub', mimeType: 'application/epub+zip', buffer: buffer! });
    await expect(page.locator('[data-epub-status]')).toContainText(words);
    expect(await book(page).evaluate((el: any) => el.pageCount)).toBe(before);
    expect(errors).toEqual([]);
  });
}
test('a file over 20 MB is refused before it is read', async ({ page }) => {
  await open(page, 'parser');
  await page.locator('[data-epub-file]').setInputFiles({ name: 'big.epub', mimeType: 'application/epub+zip', buffer: Buffer.alloc(21 * 1024 * 1024) });
  await expect(page.locator('[data-epub-status]')).toContainText(/too large/i);
});
test('a paragraph taller than a page gets a page of its own', async ({ page }) => {
  await open(page, 'parser');
  await page.locator('[data-epub-file]').setInputFiles({ name: 'long.epub', mimeType: 'application/epub+zip',
    buffer: await makeEpub({ title: 'Long', chapters: [['<p>Short.</p><p>' + 'word '.repeat(3000) + '</p><p>After.</p>']] }) });
  await expect(page.locator('[data-example-book]')).toContainText('After.');
  const texts = await page.locator('[data-example-book] le-pli-page').evaluateAll((els) => els.map((e) => e.textContent!.trim().slice(0, 6)));
  expect(texts).toEqual(['Short.', 'word w', 'After.']);
});
```

Fill in the two `null` buffers with the spec's helpers.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `make-sample-epub.mjs`** and run it. The script holds the sample's text (a title and three chapters of four to six short paragraphs each, original, about paper and books), builds a valid EPUB 3 (`mimetype` stored first and uncompressed, `META-INF/container.xml`, a package file, a nav document, one XHTML file per chapter) and writes `site/public/examples/parser/sample.epub`. Commit both the script and the file.
- [ ] **Step 4: Write `epub.ts`** to the interface. Status messages are strings from `t()`, chosen by `EpubError.reason`.
- [ ] **Step 5: Write `paginate.ts` and `renderPage`.** The measuring element is a detached-looking copy of a page: same class, same size as the book's current `--le-pli-page-width` / `--le-pli-page-height`, `visibility: hidden`, `position: absolute`.
- [ ] **Step 6: Write `EpubReader.astro` and the `parser` example.** Re-paginate when the book's page size changes (a `ResizeObserver` on the `<le-pli>`), keeping the reader near the same place: the page that holds the block that was first on the current page.
- [ ] **Step 7: Run the tests.** Expected: PASS.
- [ ] **Step 8: Commit** — `feat(site): a book from an EPUB`.

---

### Task 7: Live books in the home page's cards

**Files:**
- Create: `site/src/components/CardBook.astro`
- Modify: `site/src/components/CapabilityGrid.astro`, `site/src/components/CapabilityDrawing.astro` (kept as the not-live look)
- Test: `tests/site/cards.spec.ts`

**Interfaces:**
- Consumes: `makeLive` (Task 1), `examples` and `exampleFiles` (Task 2).
- Produces: each card holds `[data-card-book]` with the static drawing and, hidden until live, a `<le-pli>` built from the first four pages of that example (the `parser` card keeps its drawing always: its book is built by script).
- Behaviour:
  - Live only when `matchMedia('(hover: hover) and (pointer: fine)')` matches and motion is not reduced.
  - A card's book is created when the card is within 200 px of the viewport (`IntersectionObserver`) and removed, drawing restored, when it leaves.
  - When the pointer enters a card, its book turns one leaf forward; at the end it goes back to the first page.
  - The card stays a link: the title is the link and covers the text area; the book sits above it and takes its own pointer events.

- [ ] **Step 1: Write the failing tests**

```ts
test('with a mouse, a card on screen holds a live book', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  await expect.poll(() => card.locator('le-pli').evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(1);
});
test('books exist only for cards near the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  expect(await page.locator('[data-card-book] le-pli').count()).toBe(0);     // the grid is below the first screen
  await page.locator('[data-capability]').first().scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('[data-card-book] le-pli').count()).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.locator('[data-card-book] le-pli').count()).toBe(0);
});
test('on a touch screen the cards stay drawings', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await gotoHome(page);
  await page.locator('[data-capability]').first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  expect(await page.locator('[data-card-book] le-pli').count()).toBe(0);
  await expect(page.locator('[data-card-book] svg').first()).toBeVisible();
  await ctx.close();
});
test('hovering a card turns its book', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoHome(page);
  const card = page.locator('[data-capability]').first();
  await card.scrollIntoViewIfNeeded();
  const b = card.locator('le-pli');
  await expect.poll(() => b.evaluate((el: any) => el.pageCount ?? 0)).toBeGreaterThan(1);
  const before = await b.evaluate((el: any) => el.page);
  await card.hover();
  await expect.poll(() => b.evaluate((el: any) => el.page), { timeout: 15000 }).not.toBe(before);
});
test('the card title is still a link to the example', async ({ page }) => {
  await gotoHome(page);
  await page.locator('[data-capability] h3 a').first().click();
  await expect(page).toHaveURL(/\/examples\/spread\/$/);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `CardBook.astro`** and use it in `CapabilityGrid.astro`. Card books have no desk, no caption and no pause button.
- [ ] **Step 4: Run all site tests** — `npx playwright test tests/site --workers=4`. Expected: PASS, including part 1's "exactly one filled accent button" and "no sideways scroll" tests.
- [ ] **Step 5: Look at the home page** at 1360 px in both themes. Scroll the grid in and out a few times and watch for flicker when a drawing is swapped for a book. Report what you see.
- [ ] **Step 6: Commit** — `feat(site): live books in the capability cards`.

---

### Task 8: Close-out

- [ ] **Step 1:** `npm run site:build`. Expected: exit 0; `site/dist/examples/` holds `index.html` and six folders; `site/dist/ru/examples/` the same; `site/dist/404.html` exists.
- [ ] **Step 2:** `npm run typecheck`. Expected: exit 0.
- [ ] **Step 3:** `npx playwright test tests/element tests/stand --project=chromium --workers=2`. Expected: the same result as before this branch (on part 1: all of `tests/element` pass; `tests/stand/store.spec.ts:56` may fail on a checkout with no local stand data).
- [ ] **Step 4:** Add to the README's "Site" section two sentences: where an example lives (`site/src/examples/<slug>/`) and that its two files are both the running book and the shown source.
- [ ] **Step 5: Commit** — `docs(site): where examples live`.

## What this plan leaves for the next ones

- Guide and reference pages (plan 3). Example pages link to the guide; those links lead nowhere until then.
- The paper lab, the licence line, a test against the built site, the GitHub Action, launch (plan 4).
- Translating the content inside example books, if the author wants it.
- Live card books on touch screens, after the library lets vertical gestures through.
