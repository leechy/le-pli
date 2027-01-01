# The le-pli library and its first component, `<le-pli>` — design

Status: draft, 2026-12-03.

## Intent

le-pli already has its parts: a capture module (`src/capture`), paper models (`src/paper`: `curl`, `rod`, `board`)
and a sheet renderer (`src/render`). What it does not have is a way for someone else to use them. Today the only
book is `stand/book.ts`, a page-long script that wires the parts together by hand: layout of a spread, which leaf a
touch takes, mirroring for a backward turn, the fixed-step loop, which model each leaf uses.

The goal is a library people drop into a page and get a turning book without writing that script, in any of the
common web frameworks. Each framework gets a component of its own, written the way that framework expects
(its own rendering, props, events, lifecycle), not a wrapper around another component. Everything that does not
depend on the DOM framework — layout, page and leaf arithmetic, gesture routing, the simulation loop, state —
lives in shared, tested functions; each component only does what touches its framework's DOM. The first component
is a web component; it is tuned first, then the others follow. Every decision in the first step must therefore
work for all of those frameworks, and people install only the package for their own.

## Goals

- `<le-pli>` with `<le-pli-page>` children: as many pages as there are children, authored as ordinary HTML.
- Display: one page at a time, or a spread (two pages and a spine).
- Paper per page, with a default on `<le-pli>`: any rod preset, or hard (the board model) for covers.
- An API for the application around the book: read and set the current page, read and set the display, events when
  a turn starts, when it ends, and when the current page changes.
- Going to page N: immediately, without animation, in this step.
- `stand/book.ts` is rewritten on `<le-pli>` and shrinks to the page markup plus a few controls. This is the proof
  that the component is pleasant to use.

## Non-goals (this step)

- Long content split into pages by the library (CSS columns) — the next step; this one only leaves the seam for it
  (see Page sources).
- An adapter and example for foliate-js — later, after a spike (see Risks).
- Interaction modes other than turning: text selection and "reading" (touches pass over the pages) — later; the
  property exists now with one value.
- An animated jump to page N, `next()`/`prev()` without a finger, a paper-clip (corner-stapled) display.
- Framework components (React and Preact, Angular, Vue, Svelte, Solid) — after the web component is tuned; this
  step only makes sure the core leaves them nothing but their framework's own work.
- Publishing to npm.
- Tuning the paper.

## Anti-goals

- Anything that works in plain HTML but breaks in one of the target frameworks: the component must not move,
  re-create or rewrite the children a framework rendered, must not need global side effects at import, and must not
  touch `window`, `document` or WebGL when imported on a server.
- The library sanitising or running foreign content (EPUBs and the like). That belongs to the application or to
  libraries like foliate-js; le-pli only shows pages it is given.

## Constraints

- Pages are captured with HTML-in-Canvas where the browser has it, which requires the pages to be descendants of the
  `<canvas>`. A framework renders `<le-pli-page>` children where it wants them: in the light DOM of `<le-pli>`.
  The component's shadow root holds the canvas and one `<slot>` for the pages; the pages stay where the framework
  put them. Where the slot lies is decided once, when the shadow root is built, by whether the browser has
  HTML-in-Canvas (it does not change at run time): **with it**, the slot is inside the canvas (the capture module
  already follows pages through a slot); **without it**, canvas children are fallback content with no layout, so the
  slot sits in a sibling layer behind the canvas, laid out at page size and made unseen with `opacity: 0` (never
  `visibility`, which the fallback copies into its clones — see `stand/book.ts`). The slot never moves.
- The component never writes to the children a framework rendered: no attributes, no inline styles, no reordering.
  Page size reaches the pages through CSS from the shadow root (`::slotted(le-pli-page)` sized by custom properties
  set on the host); a page's side and place are exposed by `<le-pli-page>` itself as custom states
  (`le-pli-page:state(left)`, `:state(right)`, `:state(current)`), so authors can style gutters and margins per side.
- Server rendering (Next, Nuxt, SvelteKit, Angular SSR, Astro): importing the library must not fail in Node.
  `class LePli extends HTMLElement` evaluated at import would; the element classes extend a base that falls back to
  an empty class where `HTMLElement` does not exist. Custom elements are registered only by an explicit import of the
  `define` entry (or a call to `define()`), never as a side effect of importing the classes.
- Frameworks set properties before or after the element is defined and upgraded, in any order; values set before
  the upgrade must not be lost. Attributes carry strings; properties carry typed values; both are supported for
  every setting.
- Events are DOM `CustomEvent`s with lower-case names, `bubbles` and `composed`, details as plain objects. Lower-case
  names are what Angular, Vue, Svelte and Solid bind to most simply, and what React 19 maps `on…` props to.
- Children change at any time (a framework adds, removes or reorders pages): the component reacts to `slotchange`
  and to page attribute changes.
- The element may be detached and attached again (frameworks move nodes): detaching frees GPU resources, attaching
  again restores them, nothing leaks, nothing double-registers.
- Deterministic models stay deterministic; the fixed-step loop and `pointersAt` from `src/paper` are reused as is.

## Approaches considered

1. **Native components on a shared core** (taken at first, the owner's choice; given up on 2026-12-31, see 2). Each
   framework component renders its own canvas with the pages inside it and calls the shared core for the rest.
2. **Framework components as wrappers around the web component** (taken on 2026-12-31, the owner's decision). By then
   `<le-pli>` had grown what no framework should write again: the slots, the made covers and endpapers, page numbers,
   the shade by the spine, the closed book in the middle. Measured (Chrome, a book of 14 pages, built packages): of the
   17 ms it takes to bring a book up, the web component itself (its shadow root and slots) takes 0.1 ms, 1 ms on a
   processor six times slower; the rest (WebGL, sizes, styles, the paper) a native component would do as well. What a
   reader does see with a custom element is the page before the scripts have come: an unknown element, its pages one
   under another. That is answered once, for every framework and for plain HTML (see "Before the library has loaded").
   A wrapper is a component of its framework in every way a user sees (props, events, types, children); should a
   native one ever be wanted, it can take the wrapper's place without a change in anybody's code.
3. **Only the web component.** Least work; every framework user writes the same glue and types. Rejected.

## Design

### Modules

The core is split by what it may touch:

```
core, no DOM at all (runs in Node, tested there):
  paper     (exists)  paper models: curl, rod, board; presets; fixed-step helpers
  book      (new)     the book as state and arithmetic: page/leaf/spread mapping, which leaf a touch at (x, y)
                      takes and in which direction, the mirror for backward turns, layout (page size and
                      positions for a box, display and room), the fixed-step loop driven by a clock it is given,
                      state (page, display, interaction) and its rules (page semantics, cancelling a turn),
                      change notifications as plain callbacks

core, browser only, no framework (plain functions and objects, called by every component):
  capture   (exists)  HTML element → WebGL texture
  render    (exists)  draws flat pages, the turning sheet, its back, its mirror, its shadow (on the pages, and on
                      itself and the other sheets in the air: `look.self`, 0 .. 1)
  view      (new)     ties them to one canvas: renderer and capturer set up and torn down, textures followed,
                      a frame drawn from the book's state; pointer events turned into the book's touches
                      (coordinates relative to the spine, coalesced events, pointer capture)

components, one per framework, only what is native to it:
  markup (the canvas, the pages inside or beside it), props/attributes, events, lifecycle (create the view
  on mount, dispose on unmount), children changes
```

`book` is what `stand/book.ts` does today minus everything that touches the browser; its tests feed it touches and
times and check the state, the same way the paper models are tested. `view` is what is left of `stand/book.ts`
that touches the browser but no framework. A component in any framework is then a page of markup plus wiring.

### Page sources

`book` never handles pages directly but asks a page source: how many pages there are, and for page N the
element to capture and where on it the page lies (an element and a rectangle on it). Three sources are planned:

- **Elements** (this step): one `<le-pli-page>` per page; the rectangle is the whole element.
- **Columns** (next step): one element whose content is laid out in CSS columns one page wide; page N is the same
  element shifted by N column widths. `<le-pli>` uses it when it has content but no `<le-pli-page>` children.
- **External** (later): a renderer such as foliate-js that lays out columns of its own, possibly inside an iframe.

The source also tells the core when pages change (added, removed, re-laid out). `book` sees only the count and
each page's paper; the element and rectangle are for `view`. In this step only the Elements source exists; the
interface is shaped so the other two fit without changing `book` or `view`.

### Pages and leaves

Page i (0-based, in document order) is a side of a leaf.

- **Spread**, as in a printed book: page 0 lies alone on the right; leaf k carries pages 2k (front) and 2k+1
  (back); spread k shows pages 2k−1 (left) and 2k (right). With an odd page count the last leaf has no back: it
  shows plain paper there. A leaf is hard if either of its pages says `hard` (a back cover is the back of the last
  leaf); otherwise it turns with its front page's paper, or its back page's if the front names none.
- **Single**: every page is a leaf of its own, its back is the front showing through (as the renderer does without
  a back layer), and the page under it is the next one. The spine is the page's left edge. The canvas is the
  component's box, so a forward turn swings the page out over the left edge and is clipped there, as reading apps on
  a phone do; a backward turn starts with a touch on a strip along the left edge and brings the previous page in
  from beyond it (the mirrored sheet the renderer already draws). The renderer needs no change for this: the spine
  is placed at the left edge instead of the middle and no left page is drawn.

`leaf` in events is the leaf index under these rules (in single display, the page index).

`page` is the page the application asked for or the reader turned to: setting it keeps the value as set (the
spread that contains it is shown); after a turn it becomes the first page shown — the left page of the new spread,
or the right one when it lies alone, or the page itself in single display. It never changes in any other way, so a
framework that binds it both ways does not loop.

### `<le-pli>`

Attributes and properties:

- `page` — the current page, 0-based. In a spread, the spread that contains it is shown. Setting it jumps there at
  once. Default 0.
An attribute taken away is its default again (since 0.3: before, `display`, `paper`, `interaction`, `perspective` and
`aspect` kept what they had), but for `page`: the book stays open where it is.

- `display` — `single` | `spread`. Default `spread`.
- `paper` — default paper for pages that do not name one: a rod preset name (`newspaper`, `book`, `magazine`,
  `card`) or `hard`. Default `book`.
- `interaction` — `turn` only in this step; `select` and `read` are reserved.
- `perspective` — 0..1, default 0.4.
- `opening` — with one page shown, the angle of the half that is not, 90..180°, default 100 (added later, like the next one; see the interaction design).
- `scroll-through` — boolean, off by default: a finger that goes up or down over the book scrolls the site.

Read-only properties: `pageCount`, `turning` (a leaf is moving).

Events (detail in brackets):

- `pagechange` `{ page, previous, reason: 'turn' | 'set' | 'jump' }` — after a leaf has settled turned, `page` was set, or `goToPage` arrived.
- `turnstart` `{ direction: 'forward' | 'backward', leaf }` — a touch has taken a leaf.
- `turnend` `{ direction, leaf, turned: boolean }` — the leaf has come to rest.

Sizing: the component takes the size its CSS gives it. Pages keep an aspect ratio (`aspect` attribute, default
`3/4`, width over height of one page) and are made as large as fits: two side by side in a spread. By default the
pages fill the box; a lifted sheet that reaches past the box is clipped by it. `room` (attribute, property and the
CSS custom property `--le-pli-room`, CSS px, default 0; one value or top/right/bottom/left like `padding`) keeps
space around the pages inside the box for the lifted sheet, its perspective and its shadow. `room` is unrelated to
the paper's edge zone (`edge`, how far from the page's free edge a touch counts as taking the edge), which stays a
paper setting. With no height from CSS, the height follows from the width, the aspect and `room`. Each
`<le-pli-page>` is given the page size in CSS pixels (see Constraints); authors lay out page content against that
box.

Re-capture: pages are watched by the capture module as on the stand (HTML-in-Canvas reports paints itself, the
fallback watches DOM, size, images, fonts and stylesheets); every texture update redraws the book at rest. A
framework patching page content therefore just works.

Changes during a turn: a change of size, `display`, `page` or the set of pages cancels the turn in progress — the
leaf is put back where it was, `turnend` fires with `turned: false`, then the change applies. A change of `paper`
or `perspective` applies from the next turn (perspective at once at rest).

### `<le-pli-page>`

- `paper` — this page's paper, same values as on `<le-pli>`.
- Any other content is the page. The element has no shadow root and no styling of its own beyond the size the
  component gives it.

### Packaging

One package for everybody, `le-pli`, with a way in for each use (`exports`); decided on 2026-12-31, when the name was
free on npm. A separate package for each framework was tried first (`le-pli-react`, for a day) and given up, the
owner's decision: one install and one name, a wrapper is always of the book's own version, one thing to publish. What it
costs: a framework is an optional peer dependency, so nobody is warned of one too old; and Angular's own library
format does not live in such a package. Angular needs no wrapper: it takes custom elements as they are
(`CUSTOM_ELEMENTS_SCHEMA`), and gets a page of documentation.

- `le-pli` — the classes and types of `<le-pli>` and `<le-pli-page>` (`src/element/`); `le-pli/define` registers them.
  `le-pli/autoplay`, `le-pli/boot`. The core (`paper`, `book`, `capture`, `render`, `view`) is `le-pli/core`, for
  whoever builds on it. (Until 2026-12-31 the core was the package `le-pli` and the element `le-pli-element`.)
- `le-pli/react` — `<LePli>` and `<LePliPage>`, React 18 and later (an optional peer dependency); 1.4 kB gzipped.
  - Properties go to the element as its attributes, by their names there (`coverTitle` → `cover-title`): the same on
    a server as in the browser, and what the start before the library reads. `look`, an object, is set as a property.
  - `onPageChange`, `onTurnStart`, `onTurnEnd` get the detail of the element's DOM events (`pagechange`, `turnstart`,
    `turnend`): not React's synthetic events. `page` with `onPageChange` is a controlled value; `ref` is the element,
    with `next()`, `prev()`, `goToPage()`.
  - The pages are React's own children: the book never moves or rewrites them, sees what React changes in them, and
    events on what is in them are React's as anywhere.
  - Rendered on a server it puts the rules and the start script beside the book; made in the browser, nothing. It
    registers the elements when it is loaded (in the browser only). The file begins with `'use client'`.
  - The book may be at work before React has taken the server's markup over (it marks pages with `drawable`), and the
    start script marks the book: the wrapper tells React not to mind either (`suppressHydrationWarning`).
- `le-pli/vue`, `le-pli/svelte`, `le-pli/solid` (2027-01-01): wrappers of the same kind, each in its framework's manner.
  - **Vue** (3.3 and later): `defineComponent` with a render function, built like the React one. Props as attributes
    (`^name`, which Vue's server renderer writes too); `@page-change`, `@turn-start`, `@turn-end`, `v-model:page`; the
    component exposes `element`, `next()`, `prev()`, `goToPage()`. It has three roots, so what is not a prop goes to the
    book by hand (`inheritAttrs: false`).
  - **Svelte** (5.29 and later, for attachments): `.svelte` files shipped as source under the `svelte` condition.
    `bind:page`, `bind:element`, `onpagechange`…; attributes are set by an attachment (Svelte would set those the
    element has a property for as properties). Its Vite plugin, with hot reloading, looks for `</style>` in a
    component's text and writes a rule before it: the closing tags of the start markup are written in two pieces.
  - **Solid** (2.0): JSX shipped as source under the `solid` condition, as Solid's libraries are: its compiler makes
    other code for a server than for the browser. On an element with a hyphen Solid sets plain attributes, and takes
    them away for null: nothing to work around. `onPageChange`…, `ref` is the element.
  - All four pass one set of tests (`tests/frameworks/suite.ts`): the same small application made in the browser, and
    rendered on a server and taken over, in Chromium and WebKit. What those tests found went into the element itself:
    an attribute taken away, or a property set to nothing, is the default again.
  - In each, the start markup beside the book is there on a server and until the component is mounted, so that both
    sides agree while the server's markup is taken over.
- `le-pli-foliate` — books set by foliate-js (its own design note): a package of its own, for what it brings with it.

Each package is ES modules with type declarations. Before the first publish: a licence file, a README for npm, and an
install tried in an empty project.

### Before the library has loaded

A page rendered on a server shows the book before any script has come. `le-pli/boot` puts it in its place then:

- `BOOT_CSS`, rules for `le-pli:not(:defined)`: the book is a block, its pages are not shown.
- `bootScript()`, the text of a small script (the function in `src/element/boot-fn.ts`, kept as written in
  `boot-text.ts`: a build of the site may change running code into something that no longer stands alone) to put in
  the page right after the book (a wrapper does it; plain HTML
  takes one `<script>`). It works out the layout as the element will (the same arithmetic, in whole px) and writes
  rules for that one book: its height where the book sets it, the open pages where they will lie, the shade by the
  spine. Rules alone cannot: the layout rounds to whole px and takes the smaller of two sizes, and a book cannot
  measure itself in CSS.
- Once the element is defined none of it applies. The tests (`tests/element/boot.spec.ts`) take over thirty books
  (odd and even sizes, a height of their own or the box's, one page, room, covers, another aspect) and hold the two
  together: no box moves, and the picture before is the picture after.
- Shown before the library: the box, the open pages of a book without boards, the author's own cover, the shade, and
  for a cover made from attributes a board of its colour. With the library come that cover's words, page numbers, the
  boards round the pages (such a book shows only its cover before), the other half standing beside one page.
- It writes one attribute on the book (`data-le-pli-boot`) and a `<style>` in the head: a wrapper tells its framework
  not to mind (React: `suppressHydrationWarning` on the book). A site with a strict CSP gives the script its nonce, or
  goes without: then the book has no place until the library comes.

### The stand

`stand/book.html` uses `<le-pli>`: the generated pages become `<le-pli-page>` children (covers with `paper="hard"`),
the controls set `paper`, `display` and `perspective`, and the page number comes from `pagechange`. The main stand
keeps working on the lower-level modules, as the laboratory for paper.

## Risks

- **Iframes.** foliate-js renders into an iframe. Whether HTML-in-Canvas can paint an iframe's content is unknown;
  the foreignObject fallback can copy a same-origin iframe's document but not a cross-origin one. A short spike
  before the External source is designed; it does not block this step.
- **Rest state.** In this step the canvas always shows the pages, also at rest (as `stand/book.ts` does). Text
  selection later needs the real HTML pages visible at rest, as the main stand does with the fallback; the element
  must not take choices that make that hard (for example hiding pages with `visibility`, which the fallback copies
  into its clones — use opacity or stacking).

## Left to the builder

- Directory layout of the workspace and of each package; where today's `src/` modules move.
- Internal structure of `book` and `view` (classes or closures), names of internal functions, file split inside it.
- How values set before the upgrade are recovered (the usual "upgrade property" pattern is fine).
- The width of the backward-turn strip in the single display, and the edge zone values passed to the models.
- Test layout: model and book logic in Node-side tests like `tests/paper`, the element in browser tests like
  `tests/stand`. Browser tests cover the fallback everywhere and HTML-in-Canvas where the test browser has it.
- Build tooling for the two entries and the type declarations (Vite library mode plus `tsc` declarations is fine).

## Ready-made looks (2026-12-30)

What a book used to need by hand, from attributes. Every rule of ours has no weight (`:where`), so any style of the
author's wins over it.

- **The shade by the spine** is drawn by the book itself, on the pages in the air and on those that lie, always on the
  spine's side. How dark, the paper says (`book` 0.13, `magazine` 0.1, `newspaper` 0.07, `card` 0.05, covers none).
  `gutter="none"`, a number 0..1, or `--le-pli-gutter` in CSS.
- **A hard cover**, once any of these is given: `cover-title`, `cover-author`, `cover-color`, `cover-back` (the text on the
  back). The ink goes with the colour. `endpaper`: a colour, or a class of the author's with any background;
  Classes to style: `.le-pli-cover` (`-front`, `-back`), `.le-pli-cover-title`, `-author`, `-text`, `.le-pli-endpaper`,
  `.le-pli-endpaper-sheet`; or `--le-pli-cover-ink`, `--le-pli-cover-font`.
- These covers are `<le-pli-page>` children the component adds itself, so that the document's styles reach them. It is the
  one case where it adds to its content; the author's pages are not touched. They count as pages. With an odd number of
  pages a blank one is bound in before the back endpaper, as printers do.
- **The boards are larger than the pages**, as in a real book: they reach past them at the top, the bottom and the free
  edge, and are seen under both halves whenever the book is open, and round a page in the air. `cover-inset`: how far, px or
  a share of the page's width (default 2.5 %, `0` for as large as the pages). `aspect` is the pages'.
  So it is for the covers made here, and for the author's own: `<le-pli-page cover>` at both ends (a board, as
  `paper="hard"`). Endpapers, if the author has put none beside them (`pasted`), are added in the cover's colour.
  The book's page is then the board (touches, the paper models); a leaf is drawn smaller on it, cut at its own edges, so
  its shadow is its own too. `--le-pli-inset` tells the author's styles how much it came to.
- **The boards have a thickness** while they turn: `cover-thickness`, px or a share of the page's width (default 0.9 %, `0`
  for none). Their sides have the colour the cover shows at its edge just there, as if its cloth, or its picture, went
  round. Lying down, a board is as it was.
- **A closed book lies in the middle** of a spread, and moves aside as its cover (or its first page, where there is none)
  opens; the same at the back. It goes by where the cover's free edge is, so a slow finger moves it slowly and a jump at
  once. `closed-position`: `center` (default) or `side`, where the pages are when the book is open. A finger is measured
  from the spine as ever, and the spine moves: the cover comes a little faster than the finger. `--le-pli-left-x` and
  `--le-pli-right-x` are where the pages lie at rest.
- **One page shown: the book ends with the back endpaper.** The cover behind it would be seen from below.
- **What colour shows round the pages:** `cover-color`; without it the cover's own background colour, and for a cover that
  is a picture the picture's colour along its free edge, each board from its own cover. With covers of the author's own
  `cover-color` and `endpaper` say only this, and no others are made.
- **`page-numbers`** (from 1, or from the number given): at the foot, by the outer edge, not on covers and endpapers.
  `--le-pli-number-color`, `-font`, `-align`, `-bottom`, or rules for `le-pli-page::after`. To say which page is which it
  sets two custom properties in the pages' own `style`, only while it is on.
- **Running heads** are not automatic: what they should say (the title, the chapter) is to be thought over, after a look
  at how EPUB readers do it.
- A page with no background of its own is plain paper (it used to be drawn black).

## Books from foliate-js (agreed direction, not designed yet)

Splitting text into pages is not to be written here: [foliate-js](https://github.com/johnfactotum/foliate-js) does it, for
books that flow and for fixed layouts (EPUB, MOBI, KF8, FB2, CBZ, experimentally PDF); MIT. le-pli is to show its pages.
What its source says (read 2026-12-30):

- Each section is a same-origin iframe in a closed shadow root. `foliate-paginator` lays it out in CSS columns and moves
  by scrolling a container; it holds one section at a time. `foliate-fxl` has an iframe per page, scaled by a transform.
- From outside: `open(book)`, `goTo({ index, anchor })`, `next()`, `prev()`, `getContents()` (the live documents), `page`,
  `pages`, the events `load` and `relocate`; `heads` and `feet`, elements for running heads and page numbers, which it
  leaves empty for the host to fill. The book object (`sections`, `toc`, `load()`) works without its renderers.
- To solve: pictures of the neighbouring pages while only one is laid out (a second paginator, or our own capture of the
  section's document by column); the neighbouring section at a chapter's end; page numbers over the whole book, which are
  not known until every section has been laid out; keeping the place in the text when the size changes.
- It calls itself unstable and has no release: pin a commit, and keep it behind an adapter in a package of its own.
