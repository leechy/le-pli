# What a touch does in `<le-pli>` — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three interaction modes on `<le-pli>` (`turn`, `read`, `select`), a book-level grab zone, touches that wait before they are taken, pages laid out where they are drawn at rest, and a selection that is visible on both capture paths.

**Architecture:** `book` decides (pure, Node-tested): `touch` answers `take | wait | leave` from the mode, the grab zone, what lies under the finger and the pointer type. `view` finds what lies under the finger (DOM), acts on the answer (capture and `preventDefault` only on `take`), and draws the selection highlight on the HTML-in-Canvas path through `render`. `<le-pli>` lays the open pages out where they are drawn and sets `user-select` per mode.

**Tech Stack:** TypeScript 7, WebGL2, Playwright 1.65.

**Spec:** `docs/superpowers/specs/2026-12-13-le-pli-interaction-design.md` (builds on `2026-12-03-le-pli-component-design.md`).

## Global Constraints

- Every commit by `leechy <andrey@lechev.me>`: check `git config user.email` before and `git log -1 --format='%an <%ae> / %cn <%ce>'` after each commit.
- Commit messages in English, at most 500 characters, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `interaction`, cut from `shadow` (= `main`). No push, merge or deploy without the owner's word.
- `interaction` default stays `turn`; in `turn` everything behaves as today except that taps on controls reach them. The existing suite is the guard.
- `book` touches no DOM; the component never writes to its children (positions come from shadow-root CSS by page state).
- Values: `DECIDE` 12 CSS px, `FLICK` 1.2 page widths/s, grab zone `max(48, 0.12 × page width)` CSS px unless `grab` is set, line-box slack 4 CSS px.
- Controls: `a, button, input, select, textarea, label, summary, video, audio, iframe, [contenteditable], [tabindex]`.
- Whole suite: `npx playwright test --project=chromium --reporter=line --workers=4`, output to the workspace, read the tail.

## Review Focus

1. A tap on a link reaches it in every mode, `turn` included, and a drag that starts on a link still turns. — Task 4 test `a tap on a link reaches it, a drag from it turns`.
2. A touch the book let go of never turns later in the same gesture, however fast it then moves. — Task 1 test `a touch let go stays let go`.
3. At rest the open pages are hit-tested where they are drawn, on both capture paths. — Task 3 test `the text under the pointer is the text drawn there` (run with `?capture=fo` as well).
4. Changing `interaction` or `page` during a waiting touch or a turn: no stuck pointer, no turn left half done. — Task 1 test `changing the mode drops a waiting touch` and Task 4 test `mode change mid-turn`.
5. A selection kept through a turn whose page is no longer open is cleared, not drawn on the wrong page. — Task 5 test `a selection on a page turned away is cleared`.

---

### Task 1: `book` — modes, grab zone, answers (pure)

**Files:** Modify `packages/le-pli/src/book/book.ts`, `packages/le-pli/src/book/index.ts`. Test: `tests/book/interaction.spec.ts`.

**Interfaces — produces:**
- `type Interaction = 'turn' | 'read' | 'select'`; `type Over = 'text' | 'control' | 'blank'`; `type PointerKind = 'touch' | 'pen' | 'mouse'`.
- `Touch` gains optional `over?: Over` and `pointer?: PointerKind` (used on `down`; default `blank`, `touch`).
- `book.touch(t): 'take' | 'wait' | 'leave'` (was `void`). For non-down events: the gesture's answer so far (`take` when the book has it, `wait` while undecided, `leave` for a let-go or unknown id).
- `book.setInteraction(m: Interaction)`, `book.interaction`; `book.setGrab(px: number | null)` (null: the default formula); `book.grabZone(): { left: [number, number] | null; right: [number, number] | null }` in spine-relative x (for the view and tests).
- Option fields `interaction?`, `grab?` in `createBook`.

Rules (spec "Design"): grab zone = outer strip of each open page; `turn`: down on a page → `take`, except `over: 'control'` → `wait`; `read` + touch/pen: down on `text` or `control` → `wait`, on `blank` or in the grab zone → `take`; `read` + mouse: as `turn`; `select`: in the grab zone → `take`, else `leave`. A `wait` resolves on the move that brings the touch `DECIDE` px from its down: `take` if its speed over that way exceeded `FLICK` (and it is a text touch in `read`), or if it is a control touch in any mode; else `leave`. An `up` while waiting → `leave` (a tap). On `take` the buffered events start the gesture, its `start` at the down's `t`. `setInteraction`, `setPages`, `setPage`, `setDisplay`, `setPageSize` drop a waiting touch (it becomes `leave`).

- [ ] **Step 1: Write the failing tests** in `interaction.spec.ts` (reuse the synthetic-clock `drag` style of `tests/book/book.spec.ts`): `turn: a down takes at once` (answer `take`, as before); `a tap on a control waits and is left` (`wait`, then `up` → `leave`, no `turnstart`); `a drag from a control turns` (`wait` then `take` after 12 px, `turnstart`, page turns); `read: a slow move from text is left` (speed 0.3 widths/s → `leave`, no turn); `read: a flick from text turns from where it came down` (1.6 widths/s → `take`; the page turns; the first buffered x is the down's); `read: a mouse turns as in turn` (`pointer: 'mouse'`, `over: 'text'` → `take`); `read: blank takes at once`; `select: only the grab zone takes` (a down 10 px from the right edge → `take`; at the middle → `leave`; on the left page's outer 10 px at spread 1 → `take` backward); `the grab zone is max(48, 12%)` (`grabZone()` for page width 300 and 600); `setGrab overrides it`; `a touch let go stays let go` (`leave`, then a fast move → still `leave`, `turning` false); `changing the mode drops a waiting touch` (`wait`, `setInteraction('select')`, further moves → `leave`).
- [ ] **Step 2:** Run `npx playwright test tests/book --project=chromium --reporter=line`. Expected: the new file FAILS (touch returns undefined / no setInteraction); `book.spec.ts` passes.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same. Expected: PASS, all of `tests/book`.
- [ ] **Step 5:** Commit `Book: interaction modes, a grab zone and touches that wait` (with the spec, this plan and `lab/spike-select.mjs` in a docs commit before it: `Docs: design and plan of interaction modes`).

### Task 2: `view` — what lies under a finger, acting on the answer

**Files:** Modify `packages/le-pli/src/view/view.ts`. Create `packages/le-pli/src/view/under.ts`. Test: `tests/element/interaction.spec.ts` (browser; the element-test page gains `?interaction=` and a page with a link and a button).

**Interfaces:**
- Produces `underPoint(x: number, y: number, root: Document | ShadowRoot): Over` in `under.ts` (`caretPositionFromPoint`, else `caretRangeFromPoint`; over text when inside one of the character's line boxes ± 4 px; control by `closest(CONTROLS)` on `elementFromPoint`).
- `view.onPointer`: on `down` computes `over` and `pointer` (from `pointerType`), passes them; acts on the answer: `take` → `preventDefault`, pointer capture, start the loop (also on a later move that turns a `wait` into `take`); `wait`/`leave` → leave the event alone.

- [ ] **Step 1: Failing tests:** `underPoint finds text, a margin and a link` (positions from ranges and `getBoundingClientRect` of the test page's elements); `a tap on a link reaches it, a drag from it turns` (click handler counts; a drag of 0.9 → −0.7 page widths starting on the link turns, `pagechange`).
- [ ] **Step 2:** Run `npx playwright test tests/element --project=chromium --reporter=line`. Expected: FAIL (no `under.ts`; click not received).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same, then `tests/view tests/stand/book.spec.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `View: what lies under the finger; only a taken touch is held`.

### Task 3: `<le-pli>` — modes, pages where they are drawn

**Files:** Modify `packages/le-pli-element/src/le-pli.ts`. Test: `tests/element/interaction.spec.ts`.

**Interfaces:** consumes `book.setInteraction`, `book.setGrab`. Produces attributes/properties `interaction` (`turn | read | select`, default `turn`) and `grab` (CSS px, unset = default). Host `user-select`/`-webkit-user-select` `none` in `turn`/`read`, `text` in `select`; `-webkit-touch-callout: none` in `turn`/`read`. Shadow CSS: `::slotted(le-pli-page:state(left))` and `:state(right)` placed at custom properties `--le-pli-left-x/-y`, `--le-pli-right-x/-y` (set from the layout in the host's shadow style, never on children); `::slotted(le-pli-page:not(:state(current)))` `pointer-events: none`. Fallback path: the page layer is `opacity: 1` above the canvas at rest, `opacity: 0` while `turning` (switched on `turnstart`/`turnend`); the canvas is visible only while turning on that path.

- [ ] **Step 1: Failing tests:** `the text under the pointer is the text drawn there` (at rest, `document.elementFromPoint` at the centre of the drawn right page is inside page 0 and at the left page's centre inside page `left`; repeat with `?capture=fo`); `select: a mouse drag selects text` (`getSelection().toString()` non-empty, no `turnstart`); `turn: a mouse drag over text turns and selects nothing`; `read: a slow finger along a line does not turn` (`page.touchscreen` is single-tap only, so dispatch `PointerEvent`s with `pointerType: 'touch'` as the stand does); `interaction from an attribute`.
- [ ] **Step 2:** Run `npx playwright test tests/element --project=chromium --reporter=line`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same, then the whole suite. Expected: PASS.
- [ ] **Step 5:** Commit `Element: interaction modes; open pages lie where they are drawn`.

### Task 4: Mode changes mid-gesture

**Files:** Modify `le-pli.ts`, `view.ts` as needed. Test: `tests/element/interaction.spec.ts`.

- [ ] **Step 1: Failing tests:** `mode change mid-turn` (start a turn in `turn`, set `interaction = 'select'`: the turn is cancelled with `turnend {turned:false}`, the pointer is released, a later drag in the middle selects); `a waiting touch is dropped by a mode change` (down on a link, `interaction = 'select'`, move far: no turn, a later click still reaches the link).
- [ ] **Step 2:** Run. Expected: FAIL (setInteraction does not cancel a turn yet in the element; capture kept).
- [ ] **Step 3:** Implement: setting `interaction` cancels a turn (`book.cancel()`), releases the view's fingers, clears a selection in the book when leaving `select`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Element: changing the mode ends what the finger was doing`.

### Task 5: The selection, drawn and kept

**Files:** Modify `packages/le-pli/src/render/sheet-renderer.ts`, `shaders.ts` (a highlight pass over flat pages), `view.ts`. Test: `tests/render.spec.ts`, `tests/element/interaction.spec.ts`.

**Interfaces:** `Scene.highlights?: { page: 'left' | 'under'; rects: { x: number; y: number; width: number; height: number }[]; color: [number, number, number, number] }[]` — rects in page CSS px from the page's top-left; drawn as translucent quads over the flat page, after it and before the shadow. `view` collects them on `selectionchange` (ranges intersected with each open page, `getClientRects()` minus the page's own rect), only on the HTML-in-Canvas path, only when the book is not turning; colour from the page's computed `::selection` background, else `rgba(0, 120, 215, 0.35)`. A selection whose page is no longer open after a turn is cleared (`removeAllRanges` if it lies in the book).

- [ ] **Step 1: Failing tests:** render: `highlights are drawn over a flat page` (a rect 100×20 at (50, 60) in red at 0.5 → pixel at its centre is the page colour mixed half with red; outside unchanged); element: `a selection is visible on the HTML-in-Canvas path` (select a word in `select` mode, blue-ish pixels appear inside the word's drawn rect); `a selection on a page turned away is cleared` (select on page 0, turn forward → `getSelection().rangeCount` 0); `the highlight hides during a turn and returns` (select on the right page, start a turn from the grab zone and let it return → the pixels come back).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Also the spec's guard against a double highlight: once per view, select a word in a hidden probe page inside the canvas and compare its texture with and without the selection; draw our highlight only if they are equal (today they are).
- [ ] **Step 4:** Run `tests/render.spec.ts tests/element`, then the whole suite. Expected: PASS.
- [ ] **Step 5:** Commit `View: the selection drawn on the page, kept through a turn`.

### Task 6: The stand

**Files:** Modify `stand/book.ts`. Test: `tests/stand/book.spec.ts`.

- [ ] **Step 1: Failing test:** `the mode switch sets interaction` (select `select` in `[data-ui=interaction]` → `el.interaction === 'select'`; the address `?interaction=read` starts in `read`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** A `mode` select (turn / read / select) in the bar, wired to `el.interaction`; `?interaction=` in the address.
- [ ] **Step 4:** Run, then look at it in the browser pane: select text in `select`, slow finger in `read`, links.
- [ ] **Step 5:** Commit `Stand: a switch between turning, reading and selecting`.
