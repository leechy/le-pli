# What a touch does in `<le-pli>`: turning, reading, selecting — design

Status: draft, 2026-12-13.

## Intent

Today every touch on a page of `<le-pli>` is a turn: the book takes it at once, text cannot be selected, and a child
following a line with a finger turns the page (on a left-hand page, reading left to right is exactly the gesture
"back"; returning to the start of the next line on a right-hand page is "forward"). The pages are real HTML, so the
browser can select their text, follow their links and say which letter lies under a finger — the book only has to
let it, and to know which touches are meant for the paper and which for the text.

The application decides how the book behaves, with one property that every framework component carries the same
way.

## What the spike found (lab/spike-select.mjs, lab/spike-hic-dom.mjs, Chromium with HTML-in-Canvas)

- A page inside the canvas (directly or slotted, as in `<le-pli>`) is hit-tested, selected by mouse, double-click
  selects a word, links are clicked, `caretPositionFromPoint` gives the letter under a point, and the line boxes of
  a range tell text from margin. All of it at the page's **layout** position.
- In `<le-pli>` all pages are laid out at the canvas's top-left corner, not where they are drawn, and the host has
  `user-select: none`: so today none of it can work.
- With the 2D `drawElementImage` the browser paints the selection into the canvas; on our WebGL path
  (`texElementSubImage2D`) a paint is reported but the texture comes out without the selection highlight.
- Without HTML-in-Canvas the pages are ordinary (hidden) DOM: shown at rest, selection is the browser's own.

## Goals

- `interaction` on `<le-pli>` (attribute and property; reserved in the component design) takes three values:
  - **`turn`** (default): as today — any touch on a page can turn it; text cannot be selected. Taps still reach
    links.
  - **`read`**: a touch that starts on text and moves slowly is reading, not turning: the page stays put and the
    touch is the page's (links, the browser's own scrolling of nothing). Turns start off the pages,
    from the margins and other places without text, or anywhere with a quick flick. Text is not selectable. The
    same for every pointer, a mouse included (revised 2026-12-14: a mouse follows the line too).
  - **`select`**: touches on text belong to it — mouse drag, double-click, long press with handles on touch, links,
    copy. Turns start from blank space and off the pages (see Design; revised 2026-12-14, was the grab zone only).
- With **`tapToTurn`** on (property; boolean attribute `tap-to-turn`; **off by default** — a page that turns under a
  plain tap is a surprise), in every mode a **tap on blank space** (on a page or off it) turns the page with the
  same animation as a hand:
  the right page forward, the left page back (single display: the back strip back, elsewhere forward). A tap is
  let go within 300 ms without going `DECIDE`. A tap on text or a control turns nothing. `<le-pli>` also gets
  `next()` and `prev()`, which turn the same way (`book.flip(direction, now)`). (Added 2026-12-14.)
- At rest, the pages that lie open are laid out exactly where they are drawn and take pointer events; the ones not
  shown take none.
- The selection is visible at rest on both capture paths: drawn by the browser (fallback: real HTML shown at rest)
  or by the book itself (HTML-in-Canvas: highlight rectangles drawn over the flat page).
- A turn that starts hides the selection's highlight; the selection itself is kept and shown again when the pages
  lie still — unless the selected page is no longer open, then it is cleared.

## Non-goals (this step)

- Selection across the two pages of a spread (works only if the browser does it by itself; not tested or promised).
- A custom selection menu, persistent highlights, search, keyboard turning.
- A full "gesture → action" map. Modes (and `tapToTurn`) are the whole configuration.

## Anti-goals

- Writing to the children a framework rendered (unchanged from the component design): positions come from CSS in
  the shadow root (`::slotted(le-pli-page:state(left))` and so on), not from styles on the pages.
- A `read` mode that makes turning hard for adults: a deliberate flick from the text must still turn.

## Approaches considered

1. **Modes plus a reading heuristic** (proposed). Three modes the application switches (a "read / select" button is
   ordinary app UI); inside `read`, the book tells reading from turning by where the touch starts and how fast it
   goes.
2. **A full map of gestures to actions** (`onTap`, `onLongPress`, `onDragFromText`…). Flexible, but every framework
   component has to carry and document it the same way, and few people would configure it well. Rejected.
3. **No modes, all automatic.** A mouse drag that starts on text cannot be both a selection and a turn: some choice
   has to be the application's. Rejected.

## Design

### Where each piece lives (the layers of the component design)

- **`book` (no DOM)**: the decision. `touch({ type: 'down', … })` gains what lies under the point and what touches
  it, given by the caller: `over: 'text' | 'control' | 'blank'`, `pointer: 'touch' | 'pen' | 'mouse'`.
  `createBook` / `setInteraction(mode)`. In `turn` it behaves as now (except taps on controls,
  below). In `read`, a down `over` text does not take the leaf at once: it watches the first `DECIDE` units (12 CSS
  px); a move that reaches them faster than `FLICK` (1.2 page widths/s) takes the leaf from where the finger came
  down, slower lets the touch go. A down on `blank` or in the grab zone turns as in `turn`; on a `control` it waits
  the same way (a tap stays a tap). In `select`, a down on `blank` or in the grab zone takes the leaf, on a
  `control` waits, on text is let go at once. With `tapToTurn`, a tap taken (blank, grab zone) is played on as a turn from the
  leaf's edge: the hand goes past the spine in 450 ms, easing out, and lets go. See "What `touch` answers" below.
- **`view` (browser)**: asks the page what lies under a point (`caretPositionFromPoint`, `caretRangeFromPoint` where
  only that exists; the point is over text when it lies inside one of the line boxes of the character found, with a
  few px of slack; over a link when `closest('a')`); passes it to `book`; calls `preventDefault` and takes pointer
  capture only for touches the book wants, so the others are the page's. It draws the selection highlight on the
  HTML-in-Canvas path: the rectangles of `getSelection()`'s ranges that fall inside an open page, mapped onto the
  flat page, as a translucent layer in the renderer (colour from the page's computed `::selection`, else the
  system highlight); hidden while a leaf turns.
- **`render`**: a list of highlight rectangles per flat page, drawn over it.
- **`<le-pli>`**: the `interaction` attribute/property → `book.setInteraction` and `user-select` on the host (`none`
  in `turn` and `read`, `text` in `select`); layout of the open pages where they are drawn (shadow-root CSS by
  page state and two custom properties for the left and right page offsets); the pages not shown get
  `pointer-events: none`. Without HTML-in-Canvas, the page layer is shown at rest (opacity 1, above the canvas) and
  hidden again when a turn starts; the canvas draws at rest only when HTML-in-Canvas is on.
- **The stand's book**: a switch turn / read / select in the bar.

### The grab zone (dropped, see the revision below)

The rod model's own edge zone (`edge`, 48 px) only shapes how a leaf already taken is held; it is not a place to
start a turn from, and the book does not know it. This design adds a **grab zone** to the book: a strip along the
**outer** edge of every open page — the right page's right edge (forward), the left page's left edge (backward), and
in single display the page's right edge (forward) besides the existing back strip on its left. Width: property
`grab` on `<le-pli>` (CSS px, default `max(48, 12% of the page width)`). It applies to paper and hard pages alike.
In `select` and `read` it is one of the places a turn starts, even over text.

**Revised 2026-12-14: text comes first, and off the pages turns.** In `read` and `select` a down over text is the
text's even in the grab zone (selecting up to the edge of a page must work); a control waits there too. The zone no
longer decides anything; what turns instead is everything **off the open pages** inside the component: beside them,
above and below. There a down takes the leaf in every mode, whatever lies under it: right of the spine forward, left
of it back (single display: left of the page, or above/below its left half, back; the rest forward). A finger
beyond the free edge holds the leaf by the edge (the model sees it moved onto the edge). The `grab` property is
dropped (2026-12-26), with `setGrab` and `grabZone()`: they had no effect any more.

### What `touch` answers, and touches not decided yet

`book.touch(t)` returns `'take' | 'wait' | 'leave'`:

- **`take`**: the book has the leaf. The view calls `preventDefault` and takes pointer capture.
- **`wait`**: not decided (a down over text in `read`, a down over a control in any mode). The book keeps the
  touch's events; the view leaves the event alone and takes no capture. Moves stay `wait` until the touch has gone
  `DECIDE` units. Then it is either `take` — the book starts the turn from the buffered events, its timeline
  beginning at the original down (the model catches up within one frame), and the view takes capture from that
  event on — or `leave`.
- **`leave`**: the touch is the page's: the book ignores it until it lifts. A touch never changes its mind.

The host keeps `touch-action: none` in every mode (the book never scrolls); long-press selection on touch does not
depend on it (to be checked on a real phone).

### What lies under a finger

`over` is one of:

- **`text`** — inside a line box of the character under the point (a few px of slack);
- **`control`** — inside `a, button, input, select, textarea, label, summary, video, audio, iframe,
  [contenteditable], [tabindex]` (links included): something with its own behaviour;
- **`blank`** — anything else (margins, images, empty space).

A down over a `control` is `wait` in **every** mode, `turn` included: a tap (lifted before `DECIDE`) is never taken
and, with no pointer capture taken, the click reaches the control. This changes `turn` a little: today a tap on a
link is captured by the host and does not reach the link.

### The selection's life

- The highlight (HTML-in-Canvas path) is drawn whenever a selection lies in an open page, in any mode, clipped to
  each open page (a selection across the spine shows its parts on both pages; beyond that, cross-page selection is
  whatever the browser does). It follows `selectionchange`.
- Leaving `select` for `turn` or `read` clears the selection if it lies in the book (`user-select: none` returns).
- A turn may start while a selection is kept (from the grab zone in `select`): its highlight hides during the turn
  and comes back when the pages lie still, if its page is still open; otherwise the selection is cleared.
- A framework re-rendering under a selection: the browser decides what remains; the highlight just follows.

### Small rules

- A long press on text in `select` on touch is the browser's: the book does not take it, even at the page's edge.
- A page in the air (let go, or turning on its own after a tap or `next()`) is caught by a new touch anywhere, in
  every mode: the touch is taken and holds the page by its free edge, which follows the finger's travel (revised
  2026-12-14; before, such a touch was lost until the page landed).
- `read`: a touch let go of is not taken later in the same gesture, even if it then moves fast.
- `turn` keeps today's behaviour exactly (the existing tests are the guard).

## Risks

- **iOS** shows its callout/magnifier on long press over text; in `turn`/`read` that is suppressed by
  `user-select: none` and `-webkit-touch-callout: none` on the host. To be checked on a real iPhone.
- **Selection highlight colour** on HTML-in-Canvas is ours; it will differ slightly from the browser's.
- **HTML-in-Canvas may start painting selection into WebGL** in a later Chromium: then our highlight doubles it.
  The view checks once (select a word in a hidden probe page, compare textures) and draws its own only if needed.

## Left to the builder

- Values of `DECIDE`, `FLICK` and the slack around line boxes; tune on the stand.
- How the "wants this touch" answer is threaded from `book.touch` to the view.
- Test layout: the decision in `book` (Node tests with synthetic `over`), hit-testing and highlight in browser tests
  on the element test page.

## One page shown (added 2026-12-28)

- **`opening`** (90..180°, default 100): the half of the book that is not shown stands at this angle to the page. A
  leaf leans on it instead of crossing a page nobody sees, and the page turned last stays standing on it. It is drawn on
  the canvas like any sheet, so there is no seam between the turn and the rest; at rest nothing is redrawn.
- **`showThrough`** (0..1, default 0.2): how much of a page's print shows through its blank back.
- **Which way:** the first quarter of the page takes the previous page, the last quarter this one; between them the
  finger's way says (6 px): left turns on, right brings the previous page down. Where there is no page that way, the
  quarter waits for the way as well.
- **Taps** (`tap-to-turn`): the first quarter turns back, the rest turns on.
- **The next page while one is still flying:** a touch or tap beside it takes the next leaf; the flying one finishes at
  three times the speed, within 260 ms. The same on a spread.
- **`pasted`** (on a page): it is glued to the inside of a cover. A spread shows it like any page. With one page shown the
  front endpaper is no stop of its own, it is the back of the cover; the back one is the last page before the cover, and
  the two turn as one board.
- **In the hand** the paper keeps sliding as on a spread: what is slack beyond a loose bow goes out through the fingers.

### The open pages at rest are HTML (2026-12-29)

With HTML-in-Canvas the open pages used to stay inside the canvas, and the browser was told where they were drawn
(`updateElementGeometry`). On Android (Edge) the offset got into the page's picture once text was selected: the page slid
aside by its own offset over black, and the selection's handles stood elsewhere. Now, as without HTML-in-Canvas, the open
pages lie over the canvas while the book is at rest, and go under it when a page turns: selection, handles, links and
scrolling are the browser's own. The other pages stay in the canvas, to be captured. The component moves pages between two
slots (assigned by hand; the children are not touched). A page changed while it lay open is captured anew as it is turned:
for a frame or two its old picture may show. `createView` without `onrest` works as before.

Pages are laid out in whole px, size and place: at a fraction of one the lines of a page were rounded one way where it lay
and another in its picture, and jumped as it turned.

### A jump over many pages: `goToPage(page, { finger, bend })` (2026-12-29)

- **A stream:** the leaves go over one after another, hurrying in the middle. A few pages: all of them. Many: at most 12,
  the first two, the last and some real ones between, evenly. 1 to 1.3 s however far, a little more with a cover.
  (A sheaf and a thumb riffle were tried and dropped; the trial is `stand/jump.html`.) Drawn curves, not the paper model.
- **`finger`:** where the paper is held back, in fractions of the page (x from the spine, y from the top). By default
  somewhere on the lower part of the page, different every time, as are the rhythm and the hold.
- **`bend`:** how much the leaves curl, 0 to 1.2; 0.6 on a spread, 0.4 with one page shown.
- **A cover** turns as a board, with room before and after it so that no paper goes through it.
- **For the application** it is one turn: `turnstart`, `turnend`, then `pagechange` with reason `jump`. Asked for again on
  the way, it goes there next (the last one asked for counts). Touches on the way are left alone. What interrupts a jump
  (a resize, `page = n`) finds the book at its end. `page = n` still jumps with no animation.
- **Memory:** only the pages around the open one (five on either side) have textures; on a jump, those it shows, in the
  order they are seen. One that is not there yet flies by as its nearest neighbour. (Before: every page of the book, 836 MB
  for 100 pages.) Of pages the browser paints itself only those that changed are taken again.

### A hand from code, and turning by itself (2026-12-29)

- **`next(hand)`, `prev(hand)`:** a made-up hand on the real paper. `finger`: where it takes the page, in fractions (x from
  the spine, y from the top; back with one page shown, only y counts); `drift`: how far down it goes on the way (up:
  negative), which turns the page aslant; `speed` (1 as usual); `pause`: a stop halfway, ms. Left out, all is as before. A hand with
  a drift takes the paper along the spine with it (a finger slides over it), the more the greater the drift.
- **`createAutoplay(book, options)`** is in a file of its own, `le-pli/autoplay`, and uses only the book's public methods.
  Every turn has a hand of its own, which takes the page anywhere from 30 % of the way from the spine to the edge, at any
  height, all places alike, and goes aslant from there: the higher, the steeper down. Or `finger` says where, or `hand()`
  gives the whole of it. `interval` 6 s, a little uneven; the first turn sooner. At the end it leafs back
  to the first page, or stops (`atEnd`).
- **A touch or a key** on the book stops it, for good or until `resumeAfter` ms have passed since the last one. The wheel
  does not: a site scrolled past the book is not a hand on it. It waits while the book or the tab is not seen, and does
  not begin by itself with reduced motion.
- A tap still turns by the edge, wherever it falls.

### Scrolling the site over the book: `scroll-through` (2026-12-30)

- Off by default: any finger turns, whichever way it goes. On, a finger (not a mouse, not a pen) that goes up or down
  over the book is the browser's, to scroll the page the book is on (`touch-action: pan-y`), and the book does not stir.
- The finger takes a leaf once it has gone 6 px across, and more across than up or down; from there it may go aslant as it
  likes. Until then nothing lifts and the application is told nothing. Taps are as before.
- A page in the air is caught the same way: not by a finger that scrolls past.
- Turning by itself is not stopped by such a scroll (it waits while the finger is down).

### Later

- **Shadows** (between leaves in the air, and in general) wait until after the framework components. They live in the
  renderer alone; `look` is the only part of them in the public API, and may change.
