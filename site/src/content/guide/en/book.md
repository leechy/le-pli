---
title: The book
nav: The book
lead: What you can set on a book, how to turn it from code, and what it tells you. Everything here is an attribute, a property, a method or an event of the element, so it is the same in every framework.
order: 2
---

Every attribute has a property of the same name in camelCase: `cover-title` is `book.coverTitle`. The React component takes the same names as props.

## One page or two

```html
<le-pli display="single">…</le-pli>
```

- `display="spread"` (the default): two pages side by side.
- `display="single"`: one page at a time, for phones and narrow columns.

The pages and the markup are the same in both. To follow the screen, set the property:

```js
const narrow = matchMedia('(max-width: 700px)');
const fit = () => { book.display = narrow.matches ? 'single' : 'spread'; };
narrow.addEventListener('change', fit);
fit();
```

## Paper

```html
<le-pli paper="magazine">…</le-pli>
```

The paper decides how a sheet bends and settles: `newspaper`, `book` (the default), `magazine`, `card`, or `hard` for board. A page can have a paper of its own:

```html
<le-pli-page paper="card">A stiff insert</le-pli-page>
```

## Covers

Give the book a title and it gets a hard cover:

```html
<le-pli cover-title="My book" cover-author="Me" cover-color="#A8401F">…</le-pli>
```

- `cover-title`, `cover-author`: the words on the front.
- `cover-back`: the text on the back.
- `cover-color`: the colour of the boards. The ink follows it.
- `endpaper`: a colour for the paper glued inside the covers, or a class of your own.

The book then starts closed, lying in the middle, and moves aside as the cover opens. `closed-position="side"` keeps it beside the spine.

The cover and its endpaper are pages: a book with a ready-made cover has two more pages at each end, and `page` and `pageCount` count them.

To draw the covers yourself, mark your own first and last page with `cover`, and the pages glued to them with `pasted`:

```html
<le-pli>
  <le-pli-page cover>Front</le-pli-page>
  <le-pli-page pasted></le-pli-page>
  <le-pli-page>First page</le-pli-page>
  <le-pli-page>Second page</le-pli-page>
  <le-pli-page pasted></le-pli-page>
  <le-pli-page cover>Back</le-pli-page>
</le-pli>
```

## Page numbers

```html
<le-pli page-numbers>…</le-pli>
```

Numbers appear at the foot of each page, by its outer edge, from 1. `page-numbers="5"` starts from 5. Covers and endpapers have no number and are not counted. Their look is CSS: `--le-pli-number-color`, `--le-pli-number-font`, or your own rules for `le-pli-page::after`.

## What a touch does

```html
<le-pli interaction="select" scroll-through>…</le-pli>
```

- `interaction="turn"` (the default): any touch on a page can turn it.
- `interaction="read"`: a finger moving along the text does not turn the page.
- `interaction="select"`: touching text selects it. Pages turn from blank space and from beside the pages.
- `tap-to-turn`: a tap on blank space turns the page, right forward and left back.
- `scroll-through`: a finger moving up or down over the book scrolls the page the book is on, and only a finger moving across turns. Use it when the book fills most of a phone's screen, so that nobody gets stuck on it.

## Room for a lifted sheet

A sheet rises above the book while it turns, and the book's own box cuts it off. `room` keeps space free around the pages, in px or like CSS padding:

```html
<le-pli room="34px 16px">…</le-pli>
```

The same from CSS is `--le-pli-room`.

## Turning from code

```js
const book = document.querySelector('le-pli');

// turn forward, as a hand would
book.next();
// turn back
book.prev();
// leaf through to a page
book.goToPage(12);
// be there at once, with no animation
book.page = 12;
```

Pages are counted from 0. `book.pageCount` is how many there are, and `book.turning` is true while a sheet is in the air. `next()` and `prev()` answer `false` when there is nowhere to go or a finger holds a page.

To open the book at a page from the start, use the attribute:

```html
<le-pli page="4">…</le-pli>
```

## What the book tells you

Three events, all of which bubble:

```js
book.addEventListener('pagechange', (event) => {
  const { page, previous, reason } = event.detail;
});
```

- `pagechange`: the book is at another page. `reason` is `'turn'`, `'set'` or `'jump'`.
- `turnstart`: a sheet has been lifted. The detail has `direction` and `leaf`.
- `turnend`: it has landed. `turned` says whether it went over or fell back.

CSS can tell which pages lie open: `le-pli-page:state(current)`, and `:state(left)` or `:state(right)` for its side.

## Turning by itself

For a home page or a shop window, a book can leaf through itself until somebody takes it over. This lives in an entry of its own, so nobody else pays for it:

```js
import { createAutoplay } from 'le-pli/autoplay';

const autoplay = createAutoplay(book, { interval: 6000, resumeAfter: 10000 });
```

- `interval`: from one turn to the next, in ms.
- `resumeAfter`: how long after a touch it carries on. Left out, a touch stops it for good.
- `atEnd`: `'restart'` (the default) or `'stop'`.
- `onchange`: called whenever it starts or stops, for a pause button.

It returns `start()`, `stop()`, `dispose()` and `running`. It turns only while the book is on screen, and does not start by itself for a visitor who asked for reduced motion.

## Before the script has loaded

On a page rendered on a server, the browser shows `<le-pli>` as an unknown element until the library arrives: the pages lie one under another, then jump into a book. `le-pli/boot` puts the book in its place from the first paint. Add its rules to the page, and its script right after each book:

```js
import { BOOT_CSS, bootScript } from 'le-pli/boot';

const html = `
  <style>${BOOT_CSS}</style>
  <le-pli>…</le-pli>
  <script>${bootScript()}</script>
`;
```

The React component does this for you.
