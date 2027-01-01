---
title: E-books
nav: E-books
lead: An EPUB in a book that turns like paper. A second package, le-pli-foliate, opens the file and sets it in type; le-pli turns the pages.
order: 3
---

le-pli itself knows nothing of book files: it turns the pages you give it. To open an EPUB you need something that reads the file and cuts its text into pages. `le-pli-foliate` does that with [foliate-js](https://github.com/johnfactotum/foliate-js), the engine of the Foliate reader.

## Install

```bash
npm i le-pli le-pli-foliate
```

foliate-js is not on npm from its author, so this package takes it from his repository on GitHub. Installing needs access to github.com, but neither git nor an account there.

## Open a book

```html
<le-pli cover-title="My book" page-numbers style="height: 90vh"></le-pli>

<script type="module">
  import 'le-pli/define';
  import { openBook } from 'le-pli-foliate';

  const el = document.querySelector('le-pli');
  const book = await openBook(el, './book.epub');
</script>
```

The book opens as soon as its first pages are ready; the rest is laid out while one reads.

The text is cut to fit the pages at whatever size the book has. In a reader the book usually fills the window, which is what the height above is for. The cover, the endpapers and the page numbers are the element's own attributes, as for any book: see [The book](/guide/book/).

It reads EPUB, and what else foliate-js reads: MOBI and AZW3, FB2, CBZ. Not PDF.

## A file the reader picks

The source is an address, or a file: a `File` or a `Blob`. A file never leaves the browser.

```js
let book;

document.querySelector('input[type=file]').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  book?.dispose();
  book = await openBook(el, file);
});
```

## The contents

`book.toc` is the book's table of contents: each item has a `label`, an `href`, and perhaps `subitems`. `book.goTo()` leafs through to a place.

```js
for (const item of book.toc) {
  const button = document.createElement('button');
  button.textContent = item.label;
  button.onclick = () => book.goTo(item.href);
  contents.append(button);
}
```

## Where the reader is

`book.location` says where the book is open: `page` and `pageCount`, `fraction` (how far into the book, from 0 to 1), `tocItem` (the chapter), and `cfi`, the place itself. A `cfi` stays true whatever the size of the page and of the type, so it is the thing to keep.

```js
const book = await openBook(el, './book.epub', {
  start: localStorage.getItem('my-book') ?? undefined,
  onrelocate: (location) => {
    localStorage.setItem('my-book', location.cfi);
    status.textContent = `${Math.round(location.fraction * 100)} %`;
  },
});
```

`onrelocate` is told whenever the reader is elsewhere. `location` is `null` while a page that is not the book's lies open, a cover for one.

## The reader's own type

```js
await book.setStyles('html { font-size: 120% !important }');
```

The book is laid out anew and the reader stays at the same words. The same happens when the window changes size.

Styles and margins can be given from the start. Margins are fractions of the page's width.

```js
const book = await openBook(el, './book.epub', {
  styles: 'html { font-size: 110% !important }',
  margins: { side: 0.1, top: 0.08, bottom: 0.1 },
});
```

## Closing a book

```js
book.dispose();
```

It takes the book's pages out of the `<le-pli>` and lets go of the file. Do it before opening another book in the same element.

## In a framework

`openBook` needs the `<le-pli>` element itself. Every component gives it: a `ref` in React and Solid, `bind:element` in Svelte, `element` on the template ref in Vue. Open the book once the component is mounted, and dispose of it when the component goes.

## What is put into your page

A book's markup goes into your page, so it is cleaned first: scripts, frames, forms, `on…` attributes and script addresses are taken out, and nothing from outside the book is loaded.

A site with a content security policy must allow `blob:` for frames, styles, images and fonts.

## What is not there yet

- Footnotes, search, running heads.
- Books that turn right to left.
- It has been tried with books made for its tests, not with ones from shops and libraries, and not on phones.

## A parser of your own

`le-pli-foliate` is one way, not the only one. Anything that can give you a page of HTML can fill a book: a Markdown library, your own reader of a format, a server that sends pages.

```js
for (const html of pagesFromYourParser) {
  const page = document.createElement('le-pli-page');
  page.innerHTML = html;
  el.append(page);
}
```

The book follows its children: pages added or taken away are there at once. The [parser example](/examples/parser/) is a small reader of this kind, with its source.
