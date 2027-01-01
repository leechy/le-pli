---
title: Getting started
nav: Getting started
lead: Install one package, import one line, and a book is markup. This page takes you to a first book that turns.
order: 1
---

## Install

```bash
npm i le-pli
```

There is one package. The book for a framework is an entry of the same package (`le-pli/react`), not a package of its own, so this command is the same for everybody.

## Your first book

Import `le-pli/define` once, anywhere in your application. It registers two elements: `<le-pli>`, the book, and `<le-pli-page>`, a page.

```js
import 'le-pli/define';
```

After that a book is markup:

```html
<le-pli>
  <le-pli-page>A page is any markup</le-pli-page>
  <le-pli-page>…and so is the next</le-pli-page>
  <le-pli-page>Text, pictures, links</le-pli-page>
  <le-pli-page>Anything your CSS can lay out</le-pli-page>
</le-pli>
```

That is a working book: two pages lie open side by side, and a page turns when you pull it across the spine.

If you would rather choose the moment the elements are registered, import the function instead of the side effect:

```js
import { define } from 'le-pli';

define();
```

## Without a bundler

There is nothing to build. The package is plain ES modules, so a page can take it straight from a CDN:

```html
<!doctype html>
<script type="module" src="https://cdn.jsdelivr.net/npm/le-pli@0.3.0/dist/define.js"></script>

<le-pli>
  <le-pli-page>A page is any markup</le-pli-page>
  <le-pli-page>…and so is the next</le-pli-page>
</le-pli>
```

That is the whole page. The address names a version on purpose: a page that pins one keeps working when the next comes out.

The other entries are files in the same folder, `autoplay.js` for one:

```html
<script type="module">
  import { createAutoplay } from 'https://cdn.jsdelivr.net/npm/le-pli@0.3.0/dist/autoplay.js';

  createAutoplay(document.querySelector('le-pli'));
</script>
```

## Give it a size

`<le-pli>` is a block: it is as wide as the place you put it in. Its height it works out by itself from the shape of a page, so in most layouts a width is all you set.

```css
le-pli {
  max-inline-size: 900px;
  margin-inline: auto;
}
```

A page is three units wide for every four it is tall. Change that with `aspect`:

```html
<le-pli aspect="1/1">…</le-pli>
```

If your CSS gives the book a height as well, the pages are fitted inside the box you gave.

## Style the pages

A page is your own HTML, and your own CSS styles it. le-pli adds nothing to it: no padding, no background, no font.

```css
le-pli-page {
  padding: 2.5em;
  background: #fffdf8;
  color: #3a3129;
  font: 17px/1.6 Georgia, serif;
}
```

While a page lies flat it is the real page: text can be selected and links followed. While it turns, le-pli shows a picture of it bent like paper. Three habits keep that picture the same as the page:

- Set the font and the colour on `le-pli-page` itself. Do not rely on what the page would inherit from `<body>`.
- Size padding in `em` or `px`. Percentages and viewport units (`vw`, `vh`) can come out differently in the picture.
- Do not style a page from inside a media query. The picture is drawn on a sheet one page wide, and a media query is asked there about that sheet, not about the window: `@media (max-width: 700px)` can be true in the picture and false on the page. Choose by the window in a script and give the page a class.

## TypeScript

The types come with the package. Once `le-pli` is imported anywhere, `document.querySelector('le-pli')` is a `LePliElement`, with its properties and methods.

```ts
import type { LePliElement } from 'le-pli';

const book = document.querySelector('le-pli')!;
book.next();
```

## With a framework

- **React**: `le-pli/react` gives you `<LePli>` and `<LePliPage>`. See [React](/guide/react/).
- **Vue**: `le-pli/vue`. See [Vue](/guide/vue/).
- **Svelte**: `le-pli/svelte`. See [Svelte](/guide/svelte/).
- **Solid**: `le-pli/solid`. See [Solid](/guide/solid/).
- **Angular**: Angular takes the element as it is. See [Angular](/guide/angular/).

Everything the book can do is on the next page: [The book](/guide/book/). To open an EPUB in it, see [E-books](/guide/ebooks/).
