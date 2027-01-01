---
title: Solid
nav: Solid
lead: Two components, LePli and LePliPage, from the same package. Inside they are the web component; they only give it Solid's manners.
order: 6
framework: true
---

## Install

```bash
npm i le-pli
```

The components are in `le-pli/solid`. Solid 2: `solid-js` and `@solidjs/web`.

They come as JSX source, for your own build to compile: `@solidjs/vite-plugin` and SolidStart do that without being told.

## A book

```jsx
import { LePli, LePliPage } from 'le-pli/solid';

export function Book() {
  return (
    <LePli display="spread" coverTitle="My book">
      <LePliPage>A page is any JSX</LePliPage>
      <LePliPage>…and so is the next</LePliPage>
    </LePli>
  );
}
```

There is nothing else to import: `le-pli/solid` registers the elements itself when it loads in a browser.

The pages are Solid's own. The book never moves or rewrites them, so signals and event handlers inside a page work as anywhere.

```jsx
<LePli>
  {chapters.map((chapter) => (
    <LePliPage>
      <h2>{chapter.title}</h2>
      <p>{chapter.text}</p>
    </LePliPage>
  ))}
</LePli>
```

## Props

Every setting of the book is a prop, named as the attribute is but in camelCase: `cover-title` is `coverTitle`, `scroll-through` is `scrollThrough`. What each one does is on [The book](/guide/book/).

```jsx
<LePli
  display="single"
  paper="magazine"
  interaction="select"
  scrollThrough
  pageNumbers
  aspect="3/4"
  room="34px 16px"
  class="my-book"
>
  …
</LePli>
```

`class`, `style` and any other attribute go to the book's element. `<LePliPage>` takes `paper`, `cover` and `pasted`.

## The page it is open at

`page` and `onPageChange` keep a signal in step with the book:

```jsx
import { createSignal } from 'solid-js';
import { LePli, LePliPage } from 'le-pli/solid';

export function Book() {
  const [page, setPage] = createSignal(0);
  return (
    <>
      <LePli page={page()} onPageChange={(change) => setPage(change.page)}>…</LePli>
      <p>Open at {page()}</p>
    </>
  );
}
```

`onPageChange` is told of every change, whoever made it: `change.reason` is `'turn'`, `'set'` or `'jump'`. Setting `page` takes the book there at once, with no animation. To turn as a hand would, use a ref.

## Turning from code

The ref is the `<le-pli>` element itself, with its methods:

```jsx
import { LePli, LePliPage } from 'le-pli/solid';

export function Book() {
  let book;
  return (
    <>
      <LePli ref={(element) => { book = element; }}>…</LePli>
      <button onClick={() => book.prev()}>Back</button>
      <button onClick={() => book.next()}>Next</button>
      <button onClick={() => book.goToPage(0)}>To the start</button>
    </>
  );
}
```

## Events

```jsx
<LePli
  onPageChange={({ page, previous, reason }) => {}}
  onTurnStart={({ direction, leaf }) => {}}
  onTurnEnd={({ direction, leaf, turned }) => {}}
>
  …
</LePli>
```

## Rendering on a server

A book rendered on a server is in its place before any script has loaded: the component puts a few CSS rules and a small script beside the book. Nothing to set up.

- `boot={false}` leaves them out.
- `nonce="…"` goes on that style and that script, where your content security policy asks for one.

## Turning by itself

```jsx
import { onCleanup, onSettled } from 'solid-js';
import { createAutoplay } from 'le-pli/autoplay';
import { LePli, LePliPage } from 'le-pli/solid';

export function ShopWindow() {
  let book, autoplay;
  onSettled(() => { autoplay = createAutoplay(book, { resumeAfter: 10000 }); });
  onCleanup(() => autoplay?.dispose());
  return <LePli ref={(element) => { book = element; }}>…</LePli>;
}
```
