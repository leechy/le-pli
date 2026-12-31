# le-pli-foliate

E-books in [le-pli](https://www.npmjs.com/package/le-pli): the book is opened and set in type by
[foliate-js](https://github.com/johnfactotum/foliate-js), and its pages turn like paper. EPUB, and what else foliate-js
reads: MOBI and AZW3, FB2, CBZ. Not PDF.

```
npm i le-pli le-pli-foliate
```

```html
<le-pli cover-title="My book" page-numbers style="height: 90vh"></le-pli>

<script type="module">
  import 'le-pli/define';
  import { openBook } from 'le-pli-foliate';

  const el = document.querySelector('le-pli');
  const book = await openBook(el, './book.epub');
</script>
```

The source is an address, or a file the reader has picked (`File`, `Blob`): a file never leaves the browser. The cover,
the endpapers and the page numbers are the book's own attributes, as for any `<le-pli>`.

```js
book.toc                       // the contents: label, href, subitems
book.goTo(book.toc[2].href)    // leaf through to a chapter
book.location                  // the page, how far into the book, the chapter, and the place itself (cfi)
book.goTo(cfi)                 // back to a place kept from before
book.setStyles('html { font-size: 120% !important }') // the reader's own type
book.complete                  // resolves when the whole book has been laid out
book.dispose()                 // close the book
```

`openBook(el, source, options)`: `styles`, `margins`, `start` (where to open), `before` (the page of yours the book's
pages go before), `onrelocate` (told when the reader is elsewhere), `onexternallink`.

## How it works

foliate-js lays each chapter out off to the side; each page of it becomes a `<le-pli-page>`. The book opens as soon as
its first pages are ready and the rest is laid out while one reads. Only the pages near the open one have their content,
so a long book does not fill the memory. Another size of type or of the window lays the book out anew and keeps the
reader at the same words.

A book's markup goes into your page, so it is cleaned first: scripts, frames, forms, `on…` attributes and script
addresses are taken out, and nothing from outside the book is loaded. A site with a content security policy must allow
`blob:` for frames, styles, images and fonts.

## What is not there yet

Footnotes, search, running heads, books that turn right to left. Only books made for the tests have been tried, not
ones from shops and libraries; phones have not been tried.

foliate-js is not on npm from its author: this package takes it from his repository on GitHub, as an archive of one
commit, so installing it needs access to github.com (but neither git nor an account there).

## Licence

MIT. foliate-js is MIT, by John Factotum.
