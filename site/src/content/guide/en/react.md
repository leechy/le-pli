---
title: React
nav: React
lead: Two components, LePli and LePliPage, from the same package. Inside they are the web component; they only give it React's manners.
order: 3
framework: true
---

## Install

```bash
npm i le-pli
```

The components are in `le-pli/react`. React 18 or newer.

## A book

```tsx
import { LePli, LePliPage } from 'le-pli/react';

export function Book() {
  return (
    <LePli display="spread" coverTitle="My book">
      <LePliPage>A page is any JSX</LePliPage>
      <LePliPage>…and so is the next</LePliPage>
    </LePli>
  );
}
```

There is nothing else to import: `le-pli/react` registers the elements itself when it loads in a browser.

The pages are React's own children. The book never moves or rewrites them, so state, effects and event handlers inside a page work as anywhere.

```tsx
<LePli>
  {chapters.map((chapter) => (
    <LePliPage key={chapter.id}>
      <h2>{chapter.title}</h2>
      <p>{chapter.text}</p>
    </LePliPage>
  ))}
</LePli>
```

## Props

Every setting of the book is a prop, named as the attribute is but in camelCase: `cover-title` is `coverTitle`, `scroll-through` is `scrollThrough`. What each one does is on [The book](/guide/book/).

```tsx
<LePli
  display="single"
  paper="magazine"
  interaction="select"
  scrollThrough
  pageNumbers
  aspect="3/4"
  room="34px 16px"
  className="my-book"
  style={{ maxInlineSize: 900 }}
>
  …
</LePli>
```

`className`, `style` and any other HTML attribute go to the element. `<LePliPage>` takes `paper`, `cover` and `pasted`, and likewise anything a `<div>` takes.

## The page it is open at

`page` and `onPageChange` make the book controlled, like an input:

```tsx
const [page, setPage] = useState(0);

<LePli page={page} onPageChange={(change) => setPage(change.page)}>
  …
</LePli>
```

`onPageChange` is told of every change, whoever made it: `change.reason` is `'turn'`, `'set'` or `'jump'`. Setting `page` takes the book there at once, with no animation. To turn as a hand would, use a ref.

## Turning from code

The ref is the element itself, with its methods:

```tsx
import { useRef } from 'react';
import { LePli, LePliPage, type LePliElement } from 'le-pli/react';

export function Book() {
  const book = useRef<LePliElement>(null);
  return (
    <>
      <LePli ref={book}>…</LePli>
      <button onClick={() => book.current?.prev()}>Back</button>
      <button onClick={() => book.current?.next()}>Next</button>
      <button onClick={() => book.current?.goToPage(0)}>To the start</button>
    </>
  );
}
```

## Events

```tsx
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

The components use effects, so in the Next.js App Router they belong in a Client Component:

```tsx
'use client';

import { LePli, LePliPage } from 'le-pli/react';
```

## Turning by itself

```tsx
import { useEffect, useRef } from 'react';
import { createAutoplay } from 'le-pli/autoplay';
import { LePli, type LePliElement } from 'le-pli/react';

export function ShopWindow() {
  const book = useRef<LePliElement>(null);
  useEffect(() => {
    const autoplay = createAutoplay(book.current!, { resumeAfter: 10000 });
    return () => autoplay.dispose();
  }, []);
  return <LePli ref={book}>…</LePli>;
}
```
