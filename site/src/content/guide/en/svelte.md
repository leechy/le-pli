---
title: Svelte
nav: Svelte
lead: Two components, LePli and LePliPage, from the same package. Inside they are the web component; they only give it Svelte's manners.
order: 5
framework: true
---

## Install

```bash
npm i le-pli
```

The components are in `le-pli/svelte`. Svelte 5.29 or newer.

They come as Svelte source, for your own build to compile: `@sveltejs/vite-plugin-svelte` and SvelteKit do that without being told.

## A book

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';
</script>

<LePli display="spread" coverTitle="My book">
  <LePliPage>A page is any markup</LePliPage>
  <LePliPage>…and so is the next</LePliPage>
</LePli>
```

There is nothing else to import: `le-pli/svelte` registers the elements itself when it loads in a browser.

The pages are Svelte's own. The book never moves or rewrites them, so state and event handlers inside a page work as anywhere.

```svelte
<LePli>
  {#each chapters as chapter (chapter.id)}
    <LePliPage>
      <h2>{chapter.title}</h2>
      <p>{chapter.text}</p>
    </LePliPage>
  {/each}
</LePli>
```

## Props

Every setting of the book is a prop, named as the attribute is but in camelCase: `cover-title` is `coverTitle`, `scroll-through` is `scrollThrough`. What each one does is on [The book](/guide/book/).

```svelte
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

`bind:page` keeps your state in step with the book, both ways:

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';

  let page = $state(0);
</script>

<LePli bind:page>…</LePli>
<p>Open at {page}</p>
```

Setting it takes the book there at once, with no animation. To turn as a hand would, use the element's methods.

## Turning from code

`bind:element` gives you the `<le-pli>` element itself, with its methods:

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';

  let book = $state();
</script>

<LePli bind:element={book}>…</LePli>
<button onclick={() => book.prev()}>Back</button>
<button onclick={() => book.next()}>Next</button>
<button onclick={() => book.goToPage(0)}>To the start</button>
```

## Events

Each is a function, called with the event's details:

```svelte
<LePli
  onpagechange={({ page, previous, reason }) => {}}
  onturnstart={({ direction, leaf }) => {}}
  onturnend={({ direction, leaf, turned }) => {}}
>
  …
</LePli>
```

## Rendering on a server

A book rendered on a server is in its place before any script has loaded: the component puts a few CSS rules and a small script beside the book. Nothing to set up.

- `boot={false}` leaves them out.
- `nonce="…"` goes on that style and that script, where your content security policy asks for one.

## Turning by itself

```svelte
<script>
  import { createAutoplay } from 'le-pli/autoplay';
  import { LePli, LePliPage } from 'le-pli/svelte';

  let book = $state();
  $effect(() => {
    if (!book) return;
    const autoplay = createAutoplay(book, { resumeAfter: 10000 });
    return () => autoplay.dispose();
  });
</script>

<LePli bind:element={book}>…</LePli>
```
