# Site, part 1: foundation and home page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `site/` workspace that builds the le-pli home page — live hero book, two themes, two languages, framework switch — and can be deployed beside the stand.

**Architecture:** An Astro site in `site/`, a third npm workspace. Pages are static; the live book, theme, language and framework choice are small client scripts with no UI framework. The site imports `le-pli-element` from the workspace sources through a Vite alias, so it always builds against the library at the same commit.

**Tech Stack:** Astro (latest stable at the time of Task 1; record the version), TypeScript, `le-pli-element`, `@fontsource` packages for self-hosted fonts, Playwright for tests, Firebase Hosting.

**Spec:** `docs/superpowers/specs/2026-12-29-site-design.md`. Read it first; the mockup it links is private and is not needed.

**This is part 1 of 4.** The spec says everything ships together, so nothing is launched from this plan alone. Later plans, each written when the one before is done: 2 — examples; 3 — guide and reference; 4 — paper lab and launch. Three prerequisites are outside all four and have their own designs: publishing to npm, vertical gestures passing through the book, auto-turning in the library.

## Global Constraints

- Work on a branch named `site`, in its own worktree, cut from `interaction` (it has `next()`/`prev()`; use `main` instead if `interaction` has been merged). The main checkout has uncommitted library work: do not touch it.
- Commits are authored as `leechy <andrey@lechev.me>`. Check `git config user.email` in the worktree before the first commit.
- Nothing under `packages/` or `stand/` changes in this plan, except `firebase.json`, `.firebaserc` and the `stand:deploy` script in Task 8.
- Typefaces: Viaoda Libre (headings, 32 px and larger only, one weight), Mulish (text), JetBrains Mono (code). All self-hosted with their `latin`, `latin-ext`, `cyrillic` and `cyrillic-ext` subsets. No request to a font CDN.
- The fifteen colour tokens and their dark / light values are in the spec under "Palette". Copy them exactly. No other colour appears in site chrome.
- Colour roles (spec, "Colour roles"): accent means going somewhere; controls that change the current page are neutral and never a solid block; at most one filled accent button per screen.
- Languages: English at the root, Russian under `/ru/`. Code, API names and install commands are never translated.
- More languages will follow, possibly a right-to-left one. So: a language exists only as an entry in the locale table and a strings file; `<html dir>` comes from that table; and all site CSS uses logical properties (`margin-inline`, `padding-inline`, `inset-inline`, `border-inline`, `text-align: start`). The words `left` and `right` do not appear in site CSS except inside drawings.
- Phone breakpoint: 700 px.
- Touch targets are at least 44 × 44 px. Body text meets 4.5:1 contrast in both themes.
- Site tests live in `tests/site/` and run with the existing `npm test`. The site's test server is `http://127.0.0.1:5191`.
- Framework package names other than `le-pli-element` are invented placeholders (spec, "Scope and launch"). They appear only in `site/src/data/frameworks.ts`.

## Review Focus

1. **The library fails to load or throws** (old browser, no WebGL2). The hero must still show the book's pages as flat readable HTML, and the rest of the page must work. Test in Task 6.
2. **Stored choices hold garbage** (`localStorage` theme `"purple"`, framework `"jquery"`, language `"xx"`). Each falls back to its default without an error. Tests in Tasks 2, 4 and 5.
3. **"Reduce motion" is on.** The book never moves by itself and the control reads "Play". Test in Task 6.
4. **A 320 px wide screen.** No horizontal scrollbar anywhere on the home page. Test in Task 7.
5. **`localStorage` is unavailable** (private mode, blocked storage). Theme, language and framework still switch for the current page; nothing throws. Test in Task 2, through the shared helper.

---

## File structure

```
site/
  package.json            workspace "le-pli-site", scripts dev / build / preview
  astro.config.mjs        i18n, aliases to the library sources
  tsconfig.json
  src/
    styles/tokens.css     the fifteen tokens, both themes
    styles/base.css       type, links, layout helpers, control styles
    lib/store.ts          safe localStorage read/write
    lib/theme.ts          theme resolution and cycling
    lib/auto-turn.ts      the hero book's auto-turn controller
    i18n/en.ts, ru.ts     interface strings
    i18n/index.ts         t(), locales, path helpers
    data/frameworks.ts    the framework list: label, install command, code sample
    data/capabilities.ts  the six capability cards
    layouts/Base.astro    <html>, head, theme boot script, header, footer
    components/Header.astro, Footer.astro, ThemeSwitch.astro, LanguageSwitch.astro
    components/HeroBook.astro, AutoTurnControl.astro
    components/FrameworkSwitch.astro, InstallCommand.astro, CodeSample.astro
    components/CapabilityGrid.astro, LabTeaser.astro
    pages/index.astro, pages/ru/index.astro
tests/site/               one spec per task
tests/helpers/site.ts     SITE url, gotoHome()
```

---

### Task 1: The `site/` workspace builds with the library

This is the proof the spec asks for first: Astro building against the library's sources.

**Files:**
- Create: `site/package.json`, `site/astro.config.mjs`, `site/tsconfig.json`, `site/src/pages/index.astro`
- Modify: `package.json` (workspaces, scripts), `playwright.config.ts` (third web server), `.gitignore` (`site/dist`, `site/.astro`)
- Test: `tests/site/boot.spec.ts`, `tests/helpers/site.ts`

**Interfaces:**
- Produces: `SITE = 'http://127.0.0.1:5191'` and `gotoHome(page, path = '/')` from `tests/helpers/site.ts`; root scripts `site:dev`, `site:build`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/site/boot.spec.ts
import { test, expect } from '@playwright/test';
import { gotoHome } from '../helpers/site';

test('the home page holds an upgraded <le-pli> with pages', async ({ page }) => {
  await gotoHome(page);
  const book = page.locator('le-pli').first();
  await expect(book).toBeVisible();
  await expect.poll(() => book.evaluate((el: any) => el.pageCount)).toBeGreaterThan(1);
});
```

- [ ] **Step 2: Run it** — `npx playwright test tests/site/boot.spec.ts --project=chromium`. Expected: FAIL, nothing listens on 5191.

- [ ] **Step 3: Create the workspace.** `site/package.json` named `le-pli-site`, private, `"type": "module"`, scripts `dev: astro dev --host 127.0.0.1 --port 5191`, `build: astro build`, `preview: astro preview`. Dependencies: `astro`, `le-pli-element: "*"`, `le-pli: "*"`. Add `"site"` to the root `workspaces`; add root scripts `site:dev` and `site:build` that run the workspace scripts.

- [ ] **Step 4: Alias the library to its sources** in `site/astro.config.mjs` under `vite.resolve.alias`, longest first: `le-pli-element/define` → `packages/le-pli-element/src/define.ts`, `le-pli-element` → `packages/le-pli-element/src/index.ts`, `le-pli` → `packages/le-pli/src/index.ts`. Check the real entry file names before writing them.

- [ ] **Step 5: A minimal page.** `index.astro` with a `<le-pli>` holding three `<le-pli-page>` children of plain text, sized by CSS, and `<script>import 'le-pli-element/define';</script>`.

- [ ] **Step 6: Add the web server** to `playwright.config.ts`: command `npm run site:dev`, url `http://127.0.0.1:5191/`, `reuseExistingServer: true`.

- [ ] **Step 7: Run the test.** Expected: PASS in chromium and webkit. Then `npm run site:build`; expected: exit 0 and `site/dist/index.html` exists.

- [ ] **Step 8: If Astro cannot build against the sources**, stop and report with the error. Do not work around it by vendoring a built copy; the spec's choice of Astro is provisional on this step.

- [ ] **Step 9: Commit** — `Site: an Astro workspace that builds with the library`.

---

### Task 2: Colour tokens and themes

**Files:**
- Create: `site/src/styles/tokens.css`, `site/src/lib/store.ts`, `site/src/lib/theme.ts`, `site/src/layouts/Base.astro`
- Modify: `site/src/pages/index.astro` (use the layout)
- Test: `tests/site/theme.spec.ts`

**Interfaces:**
- Produces:
  - `store.read(key: string): string | null` and `store.write(key: string, value: string): void` — never throw.
  - `type Theme = 'auto' | 'light' | 'dark'`; `readTheme(): Theme`; `applyTheme(t: Theme): void`; `nextTheme(t: Theme): Theme` in the order auto → light → dark → auto.
  - Storage key `le-pli-theme`. `auto` removes the `data-theme` attribute from `<html>`; the others set it.
  - CSS custom properties, exactly: `--bg --bg2 --fg --muted --line --accent --on-accent --sel --paper --paper2 --ink --rule --code --glow --shade`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/site/theme.spec.ts
const ground = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('auto follows a dark system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await gotoHome(page);
  expect(await ground(page)).toBe('rgb(23, 19, 15)');
});
test('auto follows a light system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  expect(await ground(page)).toBe('rgb(242, 236, 225)');
});
test('a stored choice beats the system, with no flash', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('le-pli-theme', 'dark'));
  await gotoHome(page);
  // read before any deferred script could run
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  expect(await ground(page)).toBe('rgb(23, 19, 15)');
});
test('a garbage stored theme falls back to auto', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('le-pli-theme', 'purple'));
  await gotoHome(page);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
});
test('blocked storage does not break the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  await gotoHome(page);
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `tokens.css`.** Dark values under `:root[data-theme="dark"]` and under `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }`; light values under `:root`. Values from the spec's palette. `body` takes `--bg` and `--fg`.
- [ ] **Step 4: Write `store.ts` and `theme.ts`** to the interfaces above.
- [ ] **Step 5: Write `Base.astro`.** The theme is applied by an inline script in `<head>` (`is:inline`), before any stylesheet paints, so there is no flash. That inline script repeats the three lines it needs; it cannot import.
- [ ] **Step 6: Run the tests.** Expected: PASS.
- [ ] **Step 7: Commit** — `Site: colour tokens and themes`.

---

### Task 3: Type, header, footer and the theme switch

**Files:**
- Create: `site/src/styles/base.css`, `site/src/components/Header.astro`, `Footer.astro`, `ThemeSwitch.astro`
- Modify: `site/src/layouts/Base.astro`, `site/package.json` (font packages)
- Test: `tests/site/chrome.spec.ts`

**Interfaces:**
- Consumes: `readTheme`, `applyTheme`, `nextTheme` (Task 2).
- Produces: `ThemeSwitch` renders `<button data-theme-switch>`; CSS classes `.wrap` (max-width 1160 px, 32 px side padding, 20 px under 700 px), `.mono`, `.control` and `.control[aria-pressed="true"]` (the neutral selected state: `--sel` ground, `--fg` text), `.button-primary` (filled accent, `--on-accent` text), `.link-arrow`.

- [ ] **Step 1: Write the failing tests**

```ts
test('headings are Viaoda Libre, text is Mulish, both self-hosted', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await gotoHome(page);
  const font = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await font('h1')).toContain('Viaoda Libre');
  expect(await font('p')).toContain('Mulish');
  expect([...hosts]).toEqual(['127.0.0.1:5191']);
});
test('the theme switch steps auto, light, dark and remembers', async ({ page }) => {
  await gotoHome(page);
  const sw = page.locator('[data-theme-switch]');
  await expect(sw).toHaveAttribute('aria-label', /system/i);
  await sw.click(); await expect(sw).toHaveAttribute('aria-label', /light/i);
  await sw.click(); await expect(sw).toHaveAttribute('aria-label', /dark/i);
  await page.reload();
  await expect(page.locator('[data-theme-switch]')).toHaveAttribute('aria-label', /dark/i);
});
test('the theme switch is quiet and big enough to touch', async ({ page }) => {
  await gotoHome(page);
  const box = await page.locator('[data-theme-switch]').boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44);
  const s = await page.locator('[data-theme-switch]').evaluate((el) => getComputedStyle(el));
  expect(s.borderTopWidth).toBe('0px'); expect(s.backgroundColor).toBe('rgba(0, 0, 0, 0)');
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Add the fonts** as `@fontsource/viaoda-libre`, `@fontsource-variable/mulish`, `@fontsource/jetbrains-mono`; import the four subsets named in Global Constraints. If a package lacks a subset, stop and report.
- [ ] **Step 4: Write `base.css`** with the classes above. Links are `--accent`, underlined in running text.
- [ ] **Step 5: Write `Header.astro`.** Left: the wordmark "le-pli" in Viaoda Libre, 34 px, linking home. Right: links Examples, Guide, Reference, Paper lab in `--fg` (accent on hover and when current), then the language switch slot, the theme switch, and GitHub as an outlined link. Under 700 px the four text links are hidden.
- [ ] **Step 6: Write `ThemeSwitch.astro`.** One borderless button in `--muted`, 44 × 44 px, three inline SVG icons of which one shows: a half-filled circle (auto), a sun (light), a moon (dark). `aria-label` and `title` name the current mode.
- [ ] **Step 7: Write `Footer.astro`.** The name, and links Examples, Guide, GitHub in `--muted`. No licence line yet (spec, "Depends on work outside the site").
- [ ] **Step 8: Run the tests.** Expected: PASS.
- [ ] **Step 9: Commit** — `Site: type, header, footer, theme switch`.

---

### Task 4: Two languages

**Files:**
- Create: `site/src/i18n/en.ts`, `ru.ts`, `index.ts`, `site/src/components/LanguageSwitch.astro`, `site/src/pages/ru/index.astro`
- Modify: `site/astro.config.mjs`, `Base.astro`, `Header.astro`, `Footer.astro`
- Test: `tests/site/language.spec.ts`

**Interfaces:**
- Produces:
  - `interface LocaleInfo { code: string; name: string; dir: 'ltr' | 'rtl' }`; `localeTable: LocaleInfo[]` with `en` / "English" and `ru` / "Русский", both `ltr`; `type Locale` is derived from it; `locales: Locale[]`; `defaultLocale = 'en'`. Astro's i18n config, the language menu and `<html lang dir>` all read this table.
  - `t(locale: Locale, key: keyof typeof en): string` — a key missing in `ru` returns the English string.
  - `localePath(locale: Locale, path: string): string` — `('ru', '/examples/')` → `/ru/examples/`, `('en', …)` unchanged.
  - Storage key `le-pli-lang`. `Base.astro` takes a `locale` prop and sets `<html lang>`.
  - Every later component takes its text through `t()`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the Russian home page is Russian', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('header')).toContainText('Примеры');
});
test('the switch goes to the same page in the other language and remembers', async ({ page }) => {
  await gotoHome(page);
  await page.locator('[data-language-switch]').click();
  await page.getByRole('menuitem', { name: 'Русский' }).click();
  await expect(page).toHaveURL(/\/ru\/$/);
  await gotoHome(page);                       // root again
  await expect(page).toHaveURL(/\/ru\/$/);    // remembered
});
test('a first visit follows the browser language', async ({ browser }) => {
  const ctx = await browser.newContext({ locale: 'ru-RU' });
  const page = await ctx.newPage();
  await gotoHome(page);
  await expect(page).toHaveURL(/\/ru\/$/);
  await ctx.close();
});
test('the page direction comes from the locale table', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});
test('site CSS uses no physical left or right', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = 'site/src/styles/';
  const css = readdirSync(dir).map((f) => readFileSync(dir + f, 'utf8')).join('\n');
  expect(css).not.toMatch(/\b(margin|padding|border|inset)-(left|right)\b|\b(left|right)\s*:|text-align:\s*(left|right)/);
});
test('a garbage stored language stays on English', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('le-pli-lang', 'xx'));
  await gotoHome(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
test('install commands are not translated', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('[data-install-command]')).toContainText('npm i');
});
```

The last test passes only after Task 5; mark it `test.fixme` here and remove the mark there.

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Configure Astro i18n**: locales `en`, `ru`; default `en`; no prefix for the default.
- [ ] **Step 4: Write the string files and `i18n/index.ts`.** `ru.ts` is typed as `Partial<typeof en>`.
- [ ] **Step 5: Write `LanguageSwitch.astro`.** A borderless `--muted` button showing the current two-letter code, 44 px tall, opening a menu of language names in their own language. Choosing one stores it and navigates to `localePath` of the current page.
- [ ] **Step 6: Redirect on the root only.** An inline head script on `/`: if a valid choice is stored and is not `en`, or nothing is stored and `navigator.language` starts with a non-default locale, replace the location with that locale's path. Never redirect away from a prefixed page.
- [ ] **Step 7: Move the home page body into a component** used by both `pages/index.astro` and `pages/ru/index.astro`, so the two never differ in structure.
- [ ] **Step 8: Run the tests.** Expected: PASS, one `fixme`.
- [ ] **Step 9: Commit** — `Site: English and Russian`.

---

### Task 5: The framework switch drives the install command and the code sample

**Files:**
- Create: `site/src/data/frameworks.ts`, `site/src/components/FrameworkSwitch.astro`, `InstallCommand.astro`, `CodeSample.astro`
- Test: `tests/site/frameworks.spec.ts`

**Interfaces:**
- Produces:
  - `interface Framework { id: string; label: string; install: string; code: string }`
  - `frameworks: Framework[]` — the first entry is `{ id: 'element', label: 'Web Component', install: 'npm i le-pli-element', … }`.
  - Storage key `le-pli-framework`. A `le-pli:framework` `CustomEvent` on `document` with `detail: { id }` on every change.
  - `FrameworkSwitch` renders `[data-framework-switch]` with one `button[data-framework="<id>"]` per entry, `aria-pressed` on each. `InstallCommand` renders `[data-install-command]`; `CodeSample` renders `[data-code-sample]` with a tab row of the same buttons.

- [ ] **Step 1: Write the failing tests**

```ts
test('the element is selected by default', async ({ page }) => {
  await gotoHome(page);
  await expect(page.locator('[data-framework-switch] [data-framework="element"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-element');
});
test('choosing a framework changes the command and the sample everywhere', async ({ page }) => {
  await gotoHome(page);
  await page.locator('[data-framework-switch] [data-framework="react"]').click();
  await expect(page.locator('[data-install-command]')).not.toHaveText('npm i le-pli-element');
  await expect(page.locator('[data-code-sample] pre')).toContainText('LePli');
  await expect(page.locator('[data-code-sample] [data-framework="react"]')).toHaveAttribute('aria-pressed', 'true');
});
test('the choice survives a reload', async ({ page }) => {
  await gotoHome(page);
  await page.locator('[data-framework="vue"]').first().click();
  await page.reload();
  await expect(page.locator('[data-framework="vue"]').first()).toHaveAttribute('aria-pressed', 'true');
});
test('an unknown stored framework falls back to the element', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('le-pli-framework', 'jquery'));
  await gotoHome(page);
  await expect(page.locator('[data-install-command]')).toHaveText('npm i le-pli-element');
});
test('a selected option is neutral, never a solid block', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  const bg = await page.locator('[data-framework="element"]').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe('rgb(228, 217, 199)');   // --sel, light
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `frameworks.ts`** with five entries: `element`, `react`, `vue`, `angular`, `svelte`. The element's sample is the one in the spec's mockup (`import 'le-pli-element/define'` and a `<le-pli display="spread" paper="book">` with a hard cover page and two more). The other four use the placeholder package names and carry a comment at the top of the file saying they are placeholders until the packaging decision.
- [ ] **Step 4: Write the three components.** The page is rendered with the default; a small script applies the stored choice and listens for the event. Buttons use `.control`.
- [ ] **Step 5: Remove the `fixme`** left in Task 4.
- [ ] **Step 6: Run the tests.** Expected: PASS.
- [ ] **Step 7: Commit** — `Site: framework switch, install command, code sample`.

---

### Task 6: The hero book and auto-turning

**Files:**
- Create: `site/src/lib/auto-turn.ts`, `site/src/components/HeroBook.astro`, `AutoTurnControl.astro`
- Test: `tests/site/hero.spec.ts`

**Interfaces:**
- Consumes: from `LePliElement`: `next(): boolean`-like call, `page`, `pageCount`, `turning`, `display`, `goToPage(n)`. Read `packages/le-pli-element/src/le-pli.ts` for the exact signatures; do not change them.
- Produces:
  ```ts
  interface AutoTurn { readonly running: boolean; start(): void; stop(): void; dispose(): void }
  function createAutoTurn(book: LePliElement, opts?: { interval?: number; resumeAfter?: number }): AutoTurn
  ```
  Defaults: `interval` 4000 ms between turns, `resumeAfter` 10000 ms. `HeroBook` renders `[data-hero-book]` around the `<le-pli>`; `AutoTurnControl` renders `button[data-auto-turn]`.

Behaviour to implement, from the spec ("Behaviour of the hero book"):
- One leaf per interval. At the last page it goes back to the first with `goToPage(0)` and continues.
- `pointerdown` on the book stops it; after `resumeAfter` with no pointer or key input on the book it starts again, unless the visitor pressed pause.
- The button toggles it. Pressed pause is never undone by the timer.
- It does not turn while `book.turning` is true, or while the document is hidden.
- With `prefers-reduced-motion: reduce` it never starts by itself; the button reads "Play". It follows the setting if it changes while the page is open.

- [ ] **Step 1: Write the failing tests.** Use `page.clock.install()` and `page.clock.fastForward()`.

```ts
const pageOf = (page) => page.locator('[data-hero-book] le-pli').evaluate((el: any) => el.page);

test('the book turns by itself', async ({ page }) => {
  await page.clock.install(); await gotoHome(page);
  const before = await pageOf(page);
  await page.clock.fastForward(4500);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(before);
});
test('touching the book stops it, and it resumes after ten seconds', async ({ page }) => {
  await page.clock.install(); await gotoHome(page);
  await page.locator('[data-hero-book] le-pli').dispatchEvent('pointerdown');
  const held = await pageOf(page);
  await page.clock.fastForward(8000);
  expect(await pageOf(page)).toBe(held);
  await page.clock.fastForward(7000);
  await expect.poll(() => pageOf(page)).toBeGreaterThan(held);
});
test('pause stays paused', async ({ page }) => {
  await page.clock.install(); await gotoHome(page);
  await page.locator('[data-auto-turn]').click();
  const held = await pageOf(page);
  await page.clock.fastForward(30000);
  expect(await pageOf(page)).toBe(held);
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
});
test('with reduced motion the book waits for Play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install(); await gotoHome(page);
  await expect(page.locator('[data-auto-turn]')).toHaveAttribute('aria-label', /play/i);
  const held = await pageOf(page);
  await page.clock.fastForward(20000);
  expect(await pageOf(page)).toBe(held);
});
test('if the library cannot start, the pages are still readable', async ({ page }) => {
  // only the library's own modules; the checkout folder is also called le-pli, so match on packages/
  await page.route('**/packages/le-pli*/**', (r) => r.abort());
  await gotoHome(page);
  await expect(page.locator('[data-hero-book]')).toContainText('le-pli');
  await expect(page.locator('[data-install-command]')).toBeVisible();
});
test('on a phone the book is one page, leaves gutters and room to scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoHome(page);
  const book = page.locator('[data-hero-book] le-pli');
  await expect.poll(() => book.evaluate((el: any) => el.display)).toBe('single');
  const box = (await book.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(20);
  expect(390 - (box.x + box.width)).toBeGreaterThanOrEqual(20);
  expect(box.height).toBeLessThanOrEqual(844 * 2 / 3);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `HeroBook.astro`.** Twelve `<le-pli-page>` children; the first and last with `paper="hard"`. Their content is placeholder text about le-pli, one idea per spread, taken through `t()`; final copy is an open item in the spec. Without the script the pages are plain blocks laid out as a spread (one column under 700 px) with the first two visible, so the book looks the same before and after the canvas takes over.
- [ ] **Step 4: The desk.** A radial `--glow` behind the book and a blurred `--shade` ellipse under it. The book's paper uses `--paper`.
- [ ] **Step 5: Display by width.** `display="single"` under 700 px, `spread` above, set from a `matchMedia` listener.
- [ ] **Step 6: Write `auto-turn.ts`** to the interface and behaviour above.
- [ ] **Step 7: Write `AutoTurnControl.astro`.** A 44 px round outlined neutral button with pause and play icons, and a line of `--muted` mono text beside it: "Turning by itself. Grab a page to take over." above 700 px, "Swipe sideways to turn. Up and down always scrolls." below.
- [ ] **Step 8: Run the tests.** Expected: PASS. The phone-scroll promise in that second caption is not true until the library change lands; leave the caption, and do not add a test for scrolling through the book.
- [ ] **Step 9: Commit** — `Site: the hero book turns by itself`.

---

### Task 7: The rest of the home page

**Files:**
- Create: `site/src/data/capabilities.ts`, `site/src/components/CapabilityGrid.astro`, `LabTeaser.astro`, `HomePage.astro` (if not already made in Task 4)
- Test: `tests/site/home.spec.ts`

**Interfaces:**
- Produces: `interface Capability { slug: string; titleKey: string; textKey: string }` and `capabilities` with slugs, in order: `spread`, `single`, `covers`, `backgrounds`, `album`, `parser`. Each card links to `localePath(locale, '/examples/<slug>/')`. Plan 2 builds those pages against these slugs.

Order of the page, top to bottom (spec, "Structure"): header; eyebrow line, headline, one paragraph; hero book; auto-turn control; "Use it with" and the framework switch; "Get started" and the install command; capability grid with an "All examples" arrow link; "In your project" block with the code sample and a "Read the full guide" arrow link; paper lab teaser; footer.

- [ ] **Step 1: Write the failing tests**

```ts
test('six capability cards link to their examples', async ({ page }) => {
  await gotoHome(page);
  const hrefs = await page.locator('[data-capability] a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  expect(hrefs).toEqual(['spread', 'single', 'covers', 'backgrounds', 'album', 'parser'].map((s) => `/examples/${s}/`));
});
test('there is exactly one filled accent button, and it is Get started', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoHome(page);
  const filled = await page.locator('a, button').evaluateAll((els) =>
    els.filter((el) => getComputedStyle(el).backgroundColor === 'rgb(168, 64, 31)').map((el) => el.textContent!.trim()));
  expect(filled).toEqual(['Get started']);
});
test('the framework switch and Get started sit below the book', async ({ page }) => {
  await gotoHome(page);
  const y = async (sel) => (await page.locator(sel).first().boundingBox())!.y;
  expect(await y('[data-framework-switch]')).toBeGreaterThan(await y('[data-hero-book]'));
  expect(await y('.button-primary')).toBeGreaterThan(await y('[data-framework-switch]'));
});
for (const width of [320, 390, 768, 1360]) {
  test(`no sideways scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoHome(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
test('the Russian home page has the same sections', async ({ page }) => {
  await gotoHome(page, '/ru/');
  await expect(page.locator('[data-capability]')).toHaveCount(6);
  await expect(page.locator('[data-code-sample]')).toBeVisible();
});
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `capabilities.ts` and `CapabilityGrid.astro`.** Cards on `--bg2` with a `--line` border and a 14 px radius, in an auto-fit grid with a 300 px minimum column. Each card holds a small static drawing of its book for now; plan 2 replaces the drawings with live books. Colours inside the drawings are content and do not follow the theme.
- [ ] **Step 4: Write the "In your project" block** with `CodeSample`, and `LabTeaser.astro`: heading, one paragraph, four paper pills as `.control` buttons (Newspaper, Book, Card, Hard cover; Book pressed), an arrow link to `/lab/`, and a static side-view drawing.
- [ ] **Step 5: Headings.** Section headings in Viaoda Libre, `clamp(38px, 5vw, 60px)`; the page headline `clamp(52px, 8vw, 112px)`. Card titles are 32 px. Nothing is set in Viaoda Libre below 32 px (the mockup's 28 px card titles are superseded by this rule).
- [ ] **Step 6: Run the tests.** Expected: PASS in chromium and webkit.
- [ ] **Step 7: Look at it.** Open `/` and `/ru/` in both themes at 1360 and 390 px wide. Report anything that looks wrong; do not restyle beyond the spec.
- [ ] **Step 8: Commit** — `Site: home page sections`.

---

### Task 8: The site can be deployed beside the stand

**Files:**
- Modify: `firebase.json`, `.firebaserc`, `package.json` (scripts)
- Test: `tests/site/deploy-config.spec.ts`

**Interfaces:**
- Produces: hosting targets `stand` (public `dist-stand`) and `site` (public `site/dist`); root scripts `site:deploy` and an updated `stand:deploy`.

- [ ] **Step 1: Write the failing test**

```ts
import { readFileSync } from 'node:fs';
test('firebase.json has a stand target and a site target', () => {
  const cfg = JSON.parse(readFileSync('firebase.json', 'utf8'));
  const byTarget = Object.fromEntries(cfg.hosting.map((h: any) => [h.target, h.public]));
  expect(byTarget).toEqual({ stand: 'dist-stand', site: 'site/dist' });
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts;
  expect(scripts['stand:deploy']).toContain('hosting:stand');
  expect(scripts['site:deploy']).toContain('hosting:site');
});
```

- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Turn `hosting` into an array of two targets.** Keep the stand's `ignore` list on both. The Firestore block is unchanged.
- [ ] **Step 4: Update the scripts.** `stand:deploy` deploys `--only hosting:stand,firestore:rules`; `site:deploy` runs `site:build` then deploys `--only hosting:site`.
- [ ] **Step 5: Do not deploy and do not run `firebase target:apply`.** Mapping the targets to real Firebase sites needs a second site created in the Firebase project, which the author does. Add a "Hosting" section to the README that other agents can rely on. It states: the stand is at https://le-pli-dev.web.app (target `stand`, the project's default site) and stays there; the website is target `site`, not yet created, and has no address yet; the two deploy commands; the two `target:apply` commands the author runs once, with a sentence saying the stand cannot be deployed until `target:apply hosting stand le-pli-dev` has been run; and that this section is the place to update when an address changes.
- [ ] **Step 6: Run the test, then the whole suite** — `npm test` and `npm run typecheck`. Expected: all pass, including the library's existing tests.
- [ ] **Step 7: Commit** — `Site and stand as two hosting targets`.

---

## What this plan leaves for the next ones

- Live books in the capability cards, the examples gallery and its pages (plan 2).
- Guide and reference pages; the "untranslated page" note (plan 3).
- The paper lab; licence line; launch (plan 4).
- The header links to Examples, Guide, Reference and Paper lab lead nowhere until those plans land.
