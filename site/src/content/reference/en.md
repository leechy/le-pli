---
title: Reference
lead: Everything the book has, by name. How to use it is in the guide; this page is for looking things up.
---

## Entries

One package, `le-pli`, with an entry for each use:

- `le-pli/define` — registers `<le-pli>` and `<le-pli-page>`. The one entry with a side effect.
- `le-pli` — the element classes `LePliElement` and `LePliPageElement`, the function `define()`, and the types. Registers nothing by itself.
- `le-pli/react` — the components `LePli` and `LePliPage`.
- `le-pli/vue`, `le-pli/svelte`, `le-pli/solid` — the same two components for Vue, Svelte and Solid.
- `le-pli/autoplay` — a book that turns by itself.
- `le-pli/boot` — the book in its place before the library has loaded.
- `le-pli/core` — what the book is made of: the paper models, the capture of pages, the renderer and the view, with no element around them. It is described by its types.

## Attributes

Attributes of `<le-pli>`. Each has a property of the same name in camelCase (`cover-title` is `coverTitle`), and the React component takes those names as props.

- `page` — the page the book is open at, counted from 0. Default `0`. In a spread, the spread that contains it is shown.
- `display` — `spread` (default), two pages side by side, or `single`, one page at a time.
- `paper` — the paper of the pages that name none: `newspaper`, `book` (default), `magazine`, `card`, or `hard` for board.
- `interaction` — what a touch does: `turn` (default), any touch can turn; `read`, a finger along the text does not turn; `select`, touching text selects it, and pages turn from blank space and from beside the pages.
- `tap-to-turn` — a tap on blank space turns the page: the right page forward, the left one back. Off by default.
- `scroll-through` — a finger going up or down over the book scrolls the page the book is on; only a finger going across turns. Off by default.
- `opening` — with one page shown: the angle at which the other half of the book stands, in degrees, from `90` to `180` (flat). Default `100`.
- `show-through` — with one page shown: how much of what is printed on a page shows through its blank back, from `0` (opaque) to `1`.
- `gutter` — the shade of the pages toward the spine, from `0` to `1`, or `none`. Left out, it goes by the paper: darkest for `book`, none on covers. The same from CSS: `--le-pli-gutter`.
- `cover-title` — the title on the front of a ready-made hard cover. Any of the four `cover-` attributes below gives the book that cover: a cover and an endpaper at each end, which count as pages.
- `cover-author` — the author, under the title.
- `cover-color` — the colour of the boards. The ink and the frame follow it.
- `cover-back` — the text on the back cover.
- `endpaper` — the paper glued inside the covers: a colour, or a class of your own with any background.
- `cover-inset` — how far a cover reaches past the pages at the top, the bottom and the free edge: px, or a share of the page's width (`3%`). Default `2.5%`; `0` for covers as large as the pages.
- `cover-thickness` — how thick the boards are as they turn: px, or a share of the page's width. Default `0.9%`; `0` for as thin as paper.
- `closed-position` — where a closed book lies in a spread: `center` (default), moving aside as the cover opens, or `side`, where its pages are when it is open.
- `page-numbers` — numbers at the foot of the pages: present, from 1; with a number, from that one. Covers and endpapers have none and are not counted.
- `perspective` — how strongly a lifted sheet grows toward the eye, from `0` (flat) to `1`. Default `0.4`.
- `aspect` — the width of a page over its height: `0.75`, or `3/4`. Default `0.75`.
- `room` — space kept free around the pages for a lifted sheet: px, or up to four values as in CSS padding. Left out: `--le-pli-room`, else none.

## Methods and properties

Beside the properties that mirror the attributes, `<le-pli>` has:

- `next(hand?)` — turns to the next page as a hand would. Answers `false` when there is none or a finger holds a page. `hand` may say where the page is taken (`finger`: `x` from the spine, `y` from the top, in fractions of the page), how far down it goes on the way (`drift`), how fast (`speed`, from `0.2` to `3`) and a stop halfway (`pause`, in ms).
- `prev(hand?)` — the same, back.
- `goToPage(page, options?)` — leafs through to a page, however far, in about a second. `options.finger` is where the thumb holds the paper back; `options.bend` is how much the leaves curl, from `0` to `1.2`. Answers `false` when the book is there already or a finger holds a page.
- `page` — reading it gives the page the book is open at; setting it takes the book there at once, with no animation.
- `pageCount` — how many pages there are, covers and endpapers included. Read-only.
- `turning` — `true` while a sheet is in the air. Read-only.

## Events

All three bubble, and carry their details in `event.detail`.

- `pagechange` — the book is at another page. `page`, `previous`, and `reason`: `'turn'`, `'set'` or `'jump'`.
- `turnstart` — a sheet has been lifted. `direction` (`'forward'` or `'backward'`) and `leaf`.
- `turnend` — it has landed. `direction`, `leaf`, and `turned`: whether it went over or fell back.

## CSS

- `--le-pli-room` — space around the pages for a lifted sheet, as the `room` attribute.
- `--le-pli-gutter` — the shade by the spine, as the `gutter` attribute.
- `--le-pli-number-color`, `--le-pli-number-font`, `--le-pli-number-align`, `--le-pli-number-bottom` — the look of the page numbers. They are drawn by `le-pli-page::after`, which your own rules can style.
- `--le-pli-cover-ink`, `--le-pli-cover-font` — the ink and the typeface of a ready-made cover.
- `le-pli-page:state(current)` — a page that lies open. `:state(left)` and `:state(right)` say on which side.

## `<le-pli-page>`

A page. Its content is the page; it has no styling of its own. Three attributes, each with a property of the same name:

- `paper` — this page's own paper, where it is not the book's.
- `cover` — a cover: the first and the last page of a hard-bound book. It turns as a board.
- `pasted` — glued to the inside of a cover, as an endpaper is.

## `le-pli/autoplay`

```ts
import { createAutoplay } from 'le-pli/autoplay';

const autoplay = createAutoplay(book, options);
```

Options:

- `interval` — from one turn's start to the next, in ms. Default `6000`. The first turn comes sooner.
- `resumeAfter` — after a touch or a key it carries on once nobody has touched the book for this long, in ms. Left out, a touch stops it.
- `atEnd` — at the last page: `'restart'` (default) leafs back to the first, `'stop'` stops.
- `finger` — where the page is taken, in fractions of it. Left out, a different place each time.
- `hand` — a function that gives the whole hand for each turn.
- `surface` — the element where touches and keys count as somebody taking over. Default: the book.
- `onchange` — called whenever `running` changes.

It returns `running`, `start()`, `stop()` and `dispose()`. It turns only while the book is on screen and the tab is visible, and does not begin by itself when the visitor asked for reduced motion.

## `le-pli/boot`

```ts
import { BOOT_CSS, bootScript, bootNow } from 'le-pli/boot';
```

- `BOOT_CSS` — rules for the document. They apply only until the element is defined.
- `bootScript()` — the text of a script to put right after each book: it lays the book out before the library has loaded.
- `bootNow()` — the same done at once, for a page built in the browser before `define()` is called.

## `le-pli/react`

```ts
import { LePli, LePliPage, type LePliElement } from 'le-pli/react';
```

- `LePli` — the book. Its props are the attributes above in camelCase, and also:
  - `onPageChange`, `onTurnStart`, `onTurnEnd` — the three events, each called with the event's detail.
  - `boot` — rendered on a server: the book in its place before the scripts have loaded. Default `true`.
  - `nonce` — for the style and the script that `boot` adds.
  - `ref` — the `<le-pli>` element itself.
- `LePliPage` — a page: `paper`, `cover`, `pasted`, and anything a `<div>` takes.

## `le-pli/vue`

```ts
import { LePli, LePliPage, type LePliElement } from 'le-pli/vue';
```

Vue 3.3 and later.

- `LePli` — the book. Its props are the attributes above, and also:
  - `v-model:page` — the page the book is open at, both ways.
  - `@page-change`, `@turn-start`, `@turn-end` — the three events, each with the event's detail.
  - `boot`, `nonce` — as in React.
  - On a template ref: `next()`, `prev()`, `goToPage()`, and `element`, the `<le-pli>` element itself.
- `LePliPage` — a page: `paper`, `cover`, `pasted`.

## `le-pli/svelte`

```ts
import { LePli, LePliPage } from 'le-pli/svelte';
```

Svelte 5.29 and later. The components come as Svelte source, for your build to compile.

- `LePli` — the book. Its props are the attributes above in camelCase, and also:
  - `bind:page` — the page the book is open at, both ways.
  - `bind:element` — the `<le-pli>` element itself.
  - `onpagechange`, `onturnstart`, `onturnend` — the three events, each called with the event's detail.
  - `boot`, `nonce` — as in React.
- `LePliPage` — a page: `paper`, `cover`, `pasted`, and `bind:element`.

## `le-pli/solid`

```ts
import { LePli, LePliPage, type LePliElement } from 'le-pli/solid';
```

Solid 2 (`solid-js` and `@solidjs/web`). The components come as JSX source, for your build to compile.

- `LePli` — the book. Its props are the attributes above in camelCase, and also:
  - `onPageChange`, `onTurnStart`, `onTurnEnd` — the three events, each called with the event's detail.
  - `boot`, `nonce` — as in React.
  - `ref` — a function given the `<le-pli>` element itself.
- `LePliPage` — a page: `paper`, `cover`, `pasted`.

## `le-pli-foliate`

A package of its own, for e-books: `npm i le-pli le-pli-foliate`. See [E-books](/guide/ebooks/).

```ts
import { openBook } from 'le-pli-foliate';

const book = await openBook(element, source, options);
```

`element` is a `<le-pli>`. `source` is an address, a `File` or a `Blob`. Options:

- `styles` — styles of the reader's own, over the book's.
- `margins` — the page's margins, as fractions of its width: `side`, `top`, `bottom`.
- `start` — where to open the book: a `cfi`, a link from the contents, or a section and how far into it.
- `before` — the child of `<le-pli>` the book's pages go before. Default: after all it has.
- `onrelocate` — told when the reader is elsewhere, and when the pages have been laid out anew.
- `onexternallink` — a link out of the book was followed. Default: it opens in a new tab.

What it gives back:

- `toc` — the contents: items with `label`, `href` and `subitems`.
- `location` — where the reader is: `page`, `pageCount`, `fraction`, `tocItem`, `cfi`; `null` on a page that is not the book's.
- `goTo(target)` — leafs through to a place. Answers `false` when there is none such.
- `setStyles(css)` — other styles of the reader's own; the reader stays at the same words.
- `complete` — resolves when the whole book has been laid out.
- `dispose()` — takes the book's pages out and lets go of the book.
- `book` — the book as foliate-js has it, with its `metadata`.
