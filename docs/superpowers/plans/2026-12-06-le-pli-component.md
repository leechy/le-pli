# The le-pli core and `<le-pli>` web component — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the parts in `src/` into a framework-free core package `le-pli` (with a DOM-free `book` module and a browser `view` module) and build the first component on it, `<le-pli>` / `<le-pli-page>` in package `le-pli-element`, then rewrite the book stand on it.

**Architecture:** npm workspaces under `packages/`. `book` holds all page/leaf arithmetic, gesture routing, the fixed-step loop and state, and runs in Node. `view` ties a canvas, the capturer and the renderer to a `book` and turns pointer events into touches. The web component only does markup, attributes/properties, events and lifecycle.

**Tech Stack:** TypeScript 7, Vite 8 (library mode and the stand), Playwright 1.65 (Node-side and browser tests), WebGL2.

**Spec:** `docs/superpowers/specs/2026-12-03-le-pli-component-design.md`

## Global Constraints

- Every commit by `leechy <andrey@lechev.me>`: check `git config user.email` before and `git log -1 --format='%an <%ae> / %cn <%ce>'` after each commit.
- Commit messages in English, at most 500 characters in all, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `component`, cut from `rod`. No push, no merge, no deploy without the owner's word.
- The core (`packages/le-pli`) imports no framework and touches no `window`, `document`, `HTMLElement` or WebGL at import time; `book` and `paper` touch no DOM at all.
- The component never writes to its children: no attributes, no inline styles, no reordering, no `innerHTML`.
- Element classes extend `(typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement`; registration happens only through the `define` entry.
- Events: `CustomEvent`, lower-case names, `bubbles: true`, `composed: true`, plain-object details.
- Defaults from the spec: `display` `spread`, `paper` `book`, `perspective` 0.4, `aspect` 0.75, `room` 0, `page` 0.
- Paper names: `newspaper`, `book`, `magazine`, `card` (rod presets, `PAPERS`) and `hard` (board model). An unknown name falls back to the book's default paper with one `console.warn` per name.
- Pages are hidden from view with `opacity: 0`, never `visibility` (the fallback capture copies computed styles).
- Model tests run with `npx playwright test tests/<dir> --project=chromium --reporter=line`; the whole suite with `npx playwright test --project=chromium --reporter=line` (kill any dev server on 5199 first). Redirect long output to the ledger workspace and read its tail.

## Review Focus

1. A framework sets `page` (or `display`, `paper`) as a property before `define` runs: after the upgrade the value is in effect and the attribute is not needed. — Task 5 test `properties set before define survive the upgrade`.
2. The element is removed and put back (frameworks move nodes): it works again, the WebGL context and textures are not leaked, nothing is registered twice. — Task 5 test `detached and attached again it still turns`.
3. Pages are added or removed during a turn: the turn is cancelled with `turnend` `{ turned: false }`, `page` is clamped to the new count. — Task 3 test `changing the pages cancels a turn` and Task 5 test `removing a page during a turn`.
4. Zero pages, one page, an odd count in a spread: nothing throws, nothing can be grabbed where there is no page, the last leaf of an odd count shows plain paper on its back. — Task 2 tests `edge counts` and Task 3 test `nothing to grab`.
5. A box with no size (`display: none`, or no height and no width yet): nothing throws, nothing is drawn, the book lays out as soon as the box has a size. — Task 5 test `a box with no size waits`.

---

### Task 1: Workspace and the core package

**Files:**
- Move: `src/` → `packages/le-pli/src/` (`git mv`, history kept)
- Create: `packages/le-pli/package.json`, `packages/le-pli/src/index.ts`, `packages/le-pli-element/package.json`, `packages/le-pli-element/src/index.ts` (empty export for now)
- Modify: root `package.json` (`"name": "le-pli-workspace"`, `"private": true`, `"workspaces": ["packages/*"]`), `tsconfig.json` (`include` adds `packages`, `paths` for `le-pli` and `le-pli-element`), `vite.config.ts` (lib entry moves), `vite.stand.config.ts` (`resolve.alias` for both packages), every import of `src/` in `stand/`, `tests/`.

**Interfaces:**
- Produces: package `le-pli` whose `src/index.ts` re-exports `capture`, `paper`, `render` (and later `book`, `view`); import specifier `le-pli` resolving to `packages/le-pli/src/index.ts` in TypeScript (`paths`) and in the stand (`resolve.alias`). Node-side tests keep relative imports into `packages/le-pli/src/...`.

- [ ] **Step 1:** `git checkout -b component rod`; `git mv src packages/le-pli/src`.
- [ ] **Step 2:** Rewrite relative imports in `stand/` and `tests/` from `(../)+src/` to the new location (`../packages/le-pli/src/` from `stand/` and `tests/`, `../../packages/le-pli/src/` from `tests/*/`). A `sed` over the 21 files found by `grep -rlE "(\.\./)+src/" stand tests`.
- [ ] **Step 3:** Package files. `packages/le-pli/package.json`: `name` `le-pli`, `type` `module`, `sideEffects` `false`, `exports` `{ ".": "./src/index.ts" }` for now (dist comes in Task 7). Same shape for `le-pli-element` with a dependency `"le-pli": "*"`. `packages/le-pli/src/index.ts` re-exports `./capture`, `./paper`, `./render/sheet-renderer`.
- [ ] **Step 4:** Configs as listed under Files. Run `npm install` (links the workspaces), `npx tsc --noEmit`.
Expected: no output from `tsc`.
- [ ] **Step 5:** Whole suite.
Expected: 224 passed (the same count as on `rod`).
- [ ] **Step 6:** Commit the design and this plan first (`Docs: design and plan of the le-pli component`), then the move: `Workspace: the core moves to packages/le-pli`.

### Task 2: `book` — leaves, spreads and layout (pure)

**Files:**
- Create: `packages/le-pli/src/book/leaves.ts`, `packages/le-pli/src/book/layout.ts`
- Test: `tests/book/leaves.spec.ts`, `tests/book/layout.spec.ts`

**Interfaces:**
- Produces:
  - `type Display = 'single' | 'spread'`
  - `leafCount(pages: number, display: Display): number` — spread: `ceil(pages / 2)`; single: `pages`.
  - `leafSides(leaf: number, pages: number, display: Display): { front: number; back: number | null }` — spread: `2k`, `2k+1` (null past the end); single: `{ front: k, back: null }`.
  - `spreadOf(page: number, display: Display): number` — spread: `ceil(page / 2)` (page 0 → 0, 1 and 2 → 1); single: `page`.
  - `shown(spread: number, pages: number, display: Display): { left: number | null; right: number | null }` — spread: left `2s−1`, right `2s` (null outside 0..pages−1); single: `{ left: null, right: s }` when `s < pages`.
  - `firstShown(spread, pages, display): number` — left if present, else right (the value `page` takes after a turn).
  - `leafPaper(leaf, papers: (string | undefined)[], fallback: string, display): string` — `hard` if either side says `hard`; else the front's, else the back's, else `fallback`.
  - `interface Room { top: number; right: number; bottom: number; left: number }`, `parseRoom(value: string | number): Room` (CSS `padding` shorthand of px numbers; bad input → all 0).
  - `layoutBook(box: { width: number; height: number | null }, o: { display: Display; aspect: number; room: Room }): { page: { width: number; height: number }; spine: { x: number; y: number }; height: number }` — pages as large as fit in the box minus room (two across for a spread), centred; `spine` is the spread's middle or, for single, the page's left edge; `height` is the box height, or when `box.height` is null `page.height + room.top + room.bottom`. A width or height ≤ 0 gives a zero page.

- [ ] **Step 1: Write the failing tests.** `leaves.spec.ts`: a table of `(pages, display)` → `leafCount`, `leafSides`, `shown`, `spreadOf`, `firstShown` for pages 0, 1, 2, 5, 6 in both displays, including `edge counts`: 0 pages → 0 leaves and `shown(0)` all null; 5 pages in a spread → leaf 2 is `{ front: 4, back: null }`. `leafPaper`: `[undefined, 'hard']` → `hard`; `['card', undefined]` → `card`; `[undefined, undefined]` → fallback; single display uses only the front. `layout.spec.ts`: box 1200×800, spread, aspect 0.75, room 0 → page 600×800, spine (600, 0); box 1200×800 with room 40 all round → page 540×720, spine (600, 40); single 600×800 → spine x 0 (page at the left edge, centred vertically); `height: null`, width 1200, spread → height 800; `parseRoom('10 20')` → `{10, 20, 10, 20}`; zero box → zero page, no NaN.
- [ ] **Step 2:** Run `npx playwright test tests/book --project=chromium --reporter=line`.
Expected: FAIL, modules not found.
- [ ] **Step 3:** Implement both files with the signatures above.
- [ ] **Step 4:** Run the same command.
Expected: PASS.
- [ ] **Step 5:** Commit: `Book: leaves, spreads and layout as pure functions`.

### Task 3: `book` — the book itself (pure)

**Files:**
- Create: `packages/le-pli/src/book/book.ts`, `packages/le-pli/src/book/index.ts`
- Modify: `packages/le-pli/src/index.ts` (export `book`)
- Test: `tests/book/book.spec.ts`

**Interfaces:**
- Consumes: Task 2 functions; `models`, `PAPERS`, `defaults`, `STEP`, `stepTime`, `pointersAt` from `paper`.
- Produces:
  - `interface Touch { type: 'down' | 'move' | 'up' | 'cancel'; id: number; x: number; y: number; t: number }` — CSS px, x from the spine (negative to its left), y from the top of the pages, t in ms on the caller's clock.
  - `interface Frame { left: number | null; under: number | null; sheet: { front: number; back: number | null; mirror: boolean } | null }` — page indices to draw; the sheet's mesh is `book.mesh`.
  - `interface BookEvents { onpagechange?(d: { page: number; previous: number; reason: 'turn' | 'set' }): void; onturnstart?(d: { direction: 'forward' | 'backward'; leaf: number }): void; onturnend?(d: { direction: 'forward' | 'backward'; leaf: number; turned: boolean }): void }`
  - `interface Book extends BookEvents { readonly page: number; readonly display: Display; readonly paper: string; readonly pageCount: number; readonly turning: boolean; readonly pageSize: Size; readonly mesh: PaperModel['mesh']; setPages(papers: (string | undefined)[]): void; setPage(page: number): void; setDisplay(d: Display): void; setPaper(name: string): void; setPageSize(s: Size): void; touch(t: Touch): void; advance(now: number): void; frame(): Frame; cancel(): void }`
  - `createBook(o: { papers: (string | undefined)[]; display?: Display; page?: number; paper?: string; values?: Record<string, number> }): Book` — `values` overrides model parameters (the stand's `?thickness=…`).

Rules (from the spec): a `down` with no turn in progress takes, in a spread, the right page's leaf forward when `0 ≤ x ≤ width`, the left page's leaf backward when `−width ≤ x < 0`; in single, backward when `x < 0.15 × width` and there is a previous page, else forward; nothing when there is no page there, `y` outside the page, or `pageSize` is zero. A backward turn mirrors x into the model and sets `mirror`. `advance(now)` runs every fixed step due since the touch's first `t`, exactly as `stand/book.ts` does; with no touch down and the model settled (or 5 s after the last touch) the turn ends: `turnend`, then on `flipped` the spread moves by one and `page` becomes `firstShown`, then `pagechange` with `reason: 'turn'`. `setPage` keeps the value as set (clamped to 0..pageCount−1), fires `pagechange` `reason: 'set'` when it changed. `setPages`, `setPage`, `setDisplay`, `setPageSize` cancel a turn in progress first (`turnend` `turned: false`); `setPaper` applies from the next turn. Frames: forward spread `{ left: shown.left, under: right page of the next spread, sheet: { front, back } }`; backward spread `{ left: left page of the previous spread, under: shown.right, sheet: { front: back side, back: front side, mirror: true } }`; single forward `{ left: null, under: page + 1, sheet: { front: page, back: null } }`; single backward `{ left: null, under: page, sheet: { front: page − 1, back: page − 1, mirror: true } }` (the incoming page reads correctly once down; the face-up look while it comes in is left for tuning).

- [ ] **Step 1: Write the failing tests** in `book.spec.ts`, each driving `touch` and `advance` with a synthetic clock: `a drag from the right page turns forward` (6 pages, spread; `page` 0 → 1; events in order `turnstart`, `turnend {turned:true}`, `pagechange {page:1, previous:0, reason:'turn'}`); `a drag from the left page turns backward` (start at page 3 → back to page 1, `mirror` true in frames during the turn); `a short drag puts the leaf back` (`turned: false`, no `pagechange`); `setPage keeps the value as set` (set 4 → `page` 4, frame shows pages 3 and 4; a later forward turn → `page` 5); `setPage is clamped`; `changing the pages cancels a turn` (`turnend turned:false`, `page` clamped to the new count); `nothing to grab` (0 pages; touch on the left at spread 0; `y` below the page; zero page size → `turning` stays false); `single display turns one page at a time` (forward 0 → 1; a touch at x = 0.1 × width on page 1 turns back to 0); `a hard leaf uses the board model` (papers `['hard', undefined, …]`: the mesh stays flat — every row's points on one line through the spine — throughout the turn); `the same touches give the same mesh` (two books, same input → equal `checksum(mesh.positions)`).
- [ ] **Step 2:** Run `npx playwright test tests/book --project=chromium --reporter=line`.
Expected: FAIL, `createBook` not found.
- [ ] **Step 3:** Implement `createBook`, porting the loop and gesture code of `stand/book.ts` (minus everything DOM).
- [ ] **Step 4:** Run the same command.
Expected: PASS.
- [ ] **Step 5:** Commit: `Book: state, gestures and the step loop without the DOM`.

### Task 4: `view` — canvas, capture and pointers (browser)

**Files:**
- Create: `packages/le-pli/src/view/view.ts`, `packages/le-pli/src/view/index.ts`
- Modify: `packages/le-pli/src/index.ts` (export `view`)
- Test: `tests/view/view.spec.ts` with page `stand/view-test.html` + `stand/view-test.ts` (served by the stand's Vite, added to its build inputs)

**Interfaces:**
- Consumes: `Book`, `Frame`, `layoutBook` (Tasks 2–3); `createCapturer`, `supportsHtmlInCanvas` (capture); `createSheetRenderer` (render).
- Produces:
  - `canCaptureInCanvas(canvas: HTMLCanvasElement): boolean` — whether pages should be placed inside the canvas (HTML-in-Canvas available and not forced off).
  - `interface View { setPages(elements: HTMLElement[]): void; resize(o: { width: number; height: number; dpr: number; spine: { x: number; y: number }; page: Size }): void; draw(): void; attach(target: HTMLElement): void; detach(): void; dispose(): void; perspective: number; paperColor: [number, number, number] }`
  - `createView(o: { canvas: HTMLCanvasElement; book: Book; backend?: 'auto' | 'foreign-object' }): View` — owns the WebGL context work: capturer and renderer created here, re-created on context restore; textures followed (`onupdate`, `onaftercapture`) with a redraw at rest; `draw()` maps `book.frame()` page indices to layers; `attach` listens to pointer events on the target (pointer capture, coalesced moves, coordinates converted to spine-relative CSS px with the clock `performance.now()`) and runs a `requestAnimationFrame` loop calling `book.advance` and `draw` while `book.turning`; `dispose` frees everything and is safe to call twice.

- [ ] **Step 1: Write the failing test** `view.spec.ts` against `view-test.html` (6 coloured pages built in the test page, `createBook` + `createView`, spread): `it draws the open spread` (pixel at the right page's centre has page 0's colour; left half has the background); `a synthetic drag turns the page` (pointer events dispatched on the target as in the stand's `swipe` helper → `book.page` 1, pixel on the left is page 1's colour); `dispose twice is harmless`.
- [ ] **Step 2:** Run `npx playwright test tests/view --project=chromium --reporter=line`.
Expected: FAIL.
- [ ] **Step 3:** Implement, moving the DOM half of `stand/book.ts` into `createView`.
- [ ] **Step 4:** Run the same command.
Expected: PASS.
- [ ] **Step 5:** Commit: `View: a book on a canvas, its pages and the finger`.

### Task 5: `<le-pli>` and `<le-pli-page>`

**Files:**
- Create: `packages/le-pli-element/src/le-pli.ts`, `packages/le-pli-element/src/le-pli-page.ts`, `packages/le-pli-element/src/define.ts`
- Modify: `packages/le-pli-element/src/index.ts` (export both classes, no side effects), `packages/le-pli-element/package.json` (`exports` `"."` and `"./define"`)
- Test: `tests/element/element.spec.ts` with page `stand/element-test.html` + `.ts`; `tests/element/ssr.spec.ts` (Node)

**Interfaces:**
- Consumes: `createBook`, `layoutBook`, `parseRoom`, `createView`, `canCaptureInCanvas` from `le-pli`.
- Produces: `class LePliElement` (tag `le-pli`): attributes/properties `page`, `display`, `paper`, `interaction` (`turn`), `perspective`, `aspect`, `room`; read-only `pageCount`, `turning`; events `pagechange`, `turnstart`, `turnend` with the Task 3 details. `class LePliPageElement` (tag `le-pli-page`): attribute/property `paper`; custom states `left`, `right`, `current` set by the parent through an internal method (`ElementInternals.states`). `define(): void` registers both if absent; `define.ts` calls it on import.

Shadow root: `<style>` + a layer for pages + `<canvas>`. With `canCaptureInCanvas` the `<slot>` is inside the canvas; otherwise the slot is in the page layer behind the canvas with `opacity: 0`. Page size from layout reaches pages via `::slotted(le-pli-page) { width: var(--le-pli-page-width); height: var(--le-pli-page-height); display: block }` with the variables set on the host's shadow-side style (never on children). `room` = attribute, else the computed `--le-pli-room`. Lifecycle: `connectedCallback` creates book and view (or re-creates after a detach), `disconnectedCallback` disposes the view; a `ResizeObserver` on the host feeds `layoutBook` → `book.setPageSize` + `view.resize`; `slotchange` and a `MutationObserver` on children's `paper` attribute feed `book.setPages` + `view.setPages`. Properties set before upgrade are recovered in the constructor (delete own property, re-assign through the setter).

- [ ] **Step 1: Write the failing tests.** `element.spec.ts`: `six pages, a drag turns forward and fires the events in order`; `setting page jumps and fires pagechange reason set`; `display single shows one page`; `properties set before define survive the upgrade` (page script sets `el.page = 3` before importing `define`); `detached and attached again it still turns`; `removing a page during a turn` (`turnend turned:false`, `pageCount` updated); `a box with no size waits` (host `display:none`, then shown → draws); `children are untouched` (snapshot of every child's `outerHTML` before and after layout and a turn is identical); `page states` (`le-pli-page:state(right)` matches page 0 at rest). `ssr.spec.ts`: importing `packages/le-pli-element/src/index.ts` and `packages/le-pli/src/index.ts` in Node succeeds and defines nothing.
- [ ] **Step 2:** Run `npx playwright test tests/element --project=chromium --reporter=line`.
Expected: FAIL.
- [ ] **Step 3:** Implement the two classes and `define`.
- [ ] **Step 4:** Run the same command.
Expected: PASS.
- [ ] **Step 5:** Commit: `Element: <le-pli> and <le-pli-page> on the core`.

### Task 6: The book stand on `<le-pli>`

**Files:**
- Modify: `stand/book.html`, `stand/book.ts`, `stand/book-pages.ts` (pages become `<le-pli-page>` elements; covers and endpapers keep their content; covers get `paper="hard"`; side-specific styles use `:state(left)` / `:state(right)` instead of the `l`/`r` classes)
- Test: `tests/stand/book.spec.ts`

**Interfaces:**
- Consumes: `le-pli-element/define`; `PAPERS` from `le-pli`.

`book.ts` keeps: building the pages, the controls (paper → `paper` attribute, perspective, a new display switch), the status from `pagechange`, and the `?param=` overrides (passed through a `values` property on `<le-pli>` reserved for the stand: `el.values = {...}`; documented as unstable).

- [ ] **Step 1: Write the failing test** `book.spec.ts` on `book.html?bare`: `the cover turns as a board and the pages as paper` (drag the cover forward → status shows page 1; mesh check is not possible here, so check `pagechange` detail); `display single from the switch`.
- [ ] **Step 2:** Run `npx playwright test tests/stand/book.spec.ts --project=chromium --reporter=line`.
Expected: FAIL.
- [ ] **Step 3:** Rewrite the stand page.
- [ ] **Step 4:** Run the same command, then look at it in the browser pane (spread and single, forward and back, cover).
Expected: PASS; the book behaves as before.
- [ ] **Step 5:** Commit: `Stand: the book is a <le-pli>`.

### Task 7: Package builds

**Files:**
- Create: `packages/le-pli/vite.config.ts`, `packages/le-pli-element/vite.config.ts`, a `tsconfig.build.json` per package
- Modify: both `package.json` (`exports` gain `types`/`import` pointing at `dist/`, with a `source` condition pointing at `src/` that the workspace configs use; `files: ["dist"]`; `build` script), root `package.json` (`build` runs both), `vite.config.ts` at the root (the lab no longer builds the capture library)
- Test: `tests/build.spec.ts` (Node)

- [ ] **Step 1: Write the failing test** `build.spec.ts`: after `npm run build`, `packages/le-pli/dist/index.js` and `index.d.ts` exist; `packages/le-pli-element/dist/index.js`, `define.js` and their `.d.ts` exist; `le-pli-element/dist/index.js` imports `le-pli` as an external (the string `from "le-pli"` is in it, the core's code is not); importing `dist/index.js` of both in Node succeeds.
- [ ] **Step 2:** Run `npm run build; npx playwright test tests/build.spec.ts --project=chromium --reporter=line`.
Expected: FAIL.
- [ ] **Step 3:** Build configs: Vite library mode, ES only, `le-pli` external in the element package; declarations by `tsc -p tsconfig.build.json --emitDeclarationOnly`.
- [ ] **Step 4:** Run the same commands, then the whole suite.
Expected: PASS; whole suite green.
- [ ] **Step 5:** Commit: `Packages: ES builds with type declarations`.
