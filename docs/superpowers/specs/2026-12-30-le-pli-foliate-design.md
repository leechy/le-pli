# Books in `<le-pli>` through foliate-js — design

Status: first version built, 2026-12-30. Package `packages/le-pli-foliate`, stand page `stand/epub.html`.

## Intent

Show books (EPUB first) as pages that turn. Parsing and pagination are foliate-js's, not ours: a dependency at an exact
commit of the author's repository (`78914ae`; the npm package of that name is somebody else's), no fork. Its API is declared
unstable, so one file (`src/foliate.ts`) knows it.

## The difficulty

`<le-pli>` needs pictures of the pages around the open one (up to a dozen in a jump) while the open ones are live HTML.
foliate shows one place of one section, in an iframe inside a closed shadow root.

## What was tried (`lab/spike-foliate.*`, `lab/time-foliate.mjs`)

Playwright's Chromium 159, WebKit 27.2, Firefox 159 on a busy laptop, headless, pages of 400×533 px, 1x.

| Question | Answer |
| --- | --- |
| Can an iframe be captured? | No. An iframe inside a `drawable` canvas child crashes the tab in Chromium when taken with `texElementSubImage2D`; in a foreignObject image it comes out empty (all three). Touches inside one would not reach the book either. |
| Is a copy of a section laid out as the original? | Yes: in a shadow root of the site's page, with its styles, every line box at the same place to the pixel fraction (0 px difference, 114–119 boxes, all three). |
| What does foliate take to lay out a section of 34 000 letters (49 pages)? | 14 ms Chromium, 23 ms WebKit, 15 ms Firefox (median); the first 115–230 ms. |
| What does a page cost as a window onto a copy? | HTML-in-Canvas: 17 ms with the copying, 2 ms of it the painting. |

## Approaches

1. **foliate lays out, we show windows onto a copy of the result** (taken). foliate's paginator, out of sight, sets one
   section after another; each is copied out of its iframe, and a page is a shadow root with that copy, moved so that its
   column shows. The page breaks are foliate's and the browser's own.
2. **foliate's loading, our own columns.** Little is saved (the copy is needed anyway) and it is a paginator of our own.
3. **An iframe for each page.** Cannot be captured, see above.
4. **Cutting the text into pages.** Each piece would be laid out anew: indents, justified last lines, lists, floats differ.

## How it works

- **Opening** (`foliate.ts`): `makeBook`; each section is fetched from its blob URL, cleaned (below) and given to
  `foliate-paginator` (`foliate-fxl` for fixed pages) as a blob of ours. The step from column to column is exactly a page's
  width, the gap is the two side margins.
- **Taking over** (`section.ts`): a copy of the document into an inert one; its styles as they applied (media queries settled in
  the iframe, `rem` in px, `:root` as `html`); fonts under names of their own in the site's document, since fonts do not load
  from a shadow root; which pages each element is on; where in the text each page starts.
- **A page** (`Section.render`): a copy in a shadow root. What lies on other pages keeps its room but is `visibility: hidden`
  (not selected, not read aloud), what comes well after is not laid out; pictures of other pages are left out.
- **Only pages near the reader have content.** The capturer now says on the page element when a picture is about to be taken
  (`pageneeded`) and when it is no longer needed (`pagereleased`).
- **Places**: links, contents, CFI are resolved by foliate against the inert copy, then to a page by the order of the text.

### Page numbers

Everything before the reader's place is laid out before the page is shown, what follows in idle time. So the open page never
changes its number or its side; only the count grows (`location.complete`). Estimates from `size` were not needed:

| A novel, 659 000 letters, 40 chapters, 1000 pages | Chromium | WebKit | Firefox |
| --- | --- | --- | --- |
| first page shown | 0.29 s | 0.20 s | 0.24 s |
| whole book laid out | 1.0 s | 1.1 s | 1.0 s |
| other size of type, reader in the middle | 0.30 s | 0.67 s | 0.33 s |
| the same text in one file (956–966 pages): shown | 0.49 s | 3.7 s | 0.33 s |
| … other size of type | 0.9 s | 6.9 s | 2.1 s |
| … longest frame in a jump | 0.25 s | 1.0 s | 0.54 s |

Another size or style lays the book out anew; the reader's place is kept as a CFI until they turn a page, so any number of
changes comes back to the same page. Until the new pages are ready the old ones can be read and turned.

### Security

A book's content enters the site's own document, so it is cleaned before anything renders it: scripts, frames, objects, forms,
`<base>`, `on…` attributes, script URLs, animations of links, and names of custom elements (the site's would come to life) go;
the result is written as XHTML, which a browser reads back as written. An element taken out leaves an empty one, so CFIs still
count right. Resources not of the book are not loaded. The iframe has a CSP as well (`default-src 'none'`), which alone would
not do: the copy lives outside of it. A site with a CSP of its own must allow `blob:` for frames, styles, images and fonts.

## Changes in the core

- `capture/capturer.ts`, `types.ts`, `index.ts`: the two events.
- `capture/foreign-object.ts`: open shadow roots inside a page are captured (before, their content was missing), styles kept
  apart with `@scope`; pictures in inline SVG are inlined.
- `view/under.ts`: text and links inside a page's shadow root are seen under a finger.

## Missing

- **Footnotes**: sections outside the run (`linear="no"`) are not shown; `goTo` answers false. foliate has `footnotes.js`.
- **Right to left**: the text of a page is right, but `<le-pli>` turns left to right only.
- **Vertical writing**: pages come out in order, without side margins (foliate puts its gap along the text). Only looked at.
- **Fixed layout**: a page for a section, scaled to fit, on its side of the spread. The aspect of the pages is the site's to
  set. No spreads in one file, no media overlays, no PDF (refused with an error).
- **Running heads**: `location.tocItem` has what they need; page numbers are being made in `<le-pli>`.
- **Memory**: the pictures of the whole book stay loaded; a large comic book may be too much for a phone.
- Selection across pages, search, highlights. Selecting past the end of a page goes on into text of the next that is not seen.
- Real phones, and real books from shops and libraries: only books made for the tests have been tried.

## Found in foliate-js (commit 78914ae), worked around here

1. `paginator.js:1113`: `setStyles` uses `this.#view.document` in a `requestAnimationFrame`; throws if `destroy()` came first. Patch: `if (this.#view)`.
2. `paginator.js:671` with `558`: the view is in place before its iframe has loaded; the first `ResizeObserver` call then lays out a
   document that has no root yet ("Cannot destructure property 'style' of 'el'"). Patch: `render()` returns until `load` has resolved.
3. `paginator.js:1122`: `destroy()` unobserves `this`, but `#container` is observed; and it throws when nothing was shown. Patch:
   `this.#observer.disconnect()`, `this.#view?.destroy()`.
4. `paginator.js:650`: styles inside a chapter (`<style>`, `style=""`) are not given the replacements that style sheets get (`vw`, breaks, `-epub-`).
5. `paginator.js:661`: page breaks become `-webkit-column-break-*`, which Firefox does not know (`CSS.supports` is false). Patch: `break-*: column`.
6. `paginator.js:351`: the height of a picture is limited by the margins twice (`height` is the container's, already without them).

Read in the source, not run into here:

7. `view.js:279`: `.find(x => x.index = resolved.index)` assigns instead of comparing.
8. `epub.js:695`: `nodeName !== 'idref'` should be `'itemref'`: the ID in a CFI is always thrown away.
9. `epub.js:833–836`: after `child.replaceWith(…)`, `child.nextSibling` is null: only the first processing instruction is handled.
10. `epub.js:999` with `1052`: sections without a manifest item are left out of `sections` but not of `spine`: links after one lead a section too far.
11. `fixed-layout.js:20`: a viewport given as a string comes back as an array of pairs. Patch: `Object.fromEntries(…)`.
12. `fixed-layout.js:275, 280`: sections are loaded and never unloaded.
13. `comic-book.js:6`: pictures get no MIME type: SVG pages stay empty (seen).

## Publishing

`le-pli-foliate` is a package of its own (the owner's decision, 2026-12-31): it depends on `le-pli` (0.2 and later: the
events `pageneeded` and `pagereleased`, and pages with shadow roots captured in every browser) and on foliate-js, which
its author does not publish to npm. It is taken as an archive of one commit over HTTPS
(`https://github.com/johnfactotum/foliate-js/archive/<commit>.tar.gz`): no git and no key for GitHub are needed to
install it. Tried as a stranger would: both packages packed, installed into an empty project with an empty npm cache
and git put out of use, built with Vite, the sample book opened and leafed through in Chromium and WebKit. Vite warns
of a glob pattern in foliate's `pdf.js` (which is never loaded here); the build is right.
