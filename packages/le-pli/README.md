# le-pli

Pages that turn like paper. A book of ordinary HTML pages: the page under your finger bends where you took it and the
way you pull it, falls by itself when you let go, and casts its shadow. At rest a page is plain DOM, so its text can be
selected, its links followed and its buttons pressed.

Demo and documentation: [le-pli.dev](https://le-pli.dev)

```
npm i le-pli
```

## A web component

```html
<le-pli style="height: 80vh">
  <le-pli-page>Anything you like</le-pli-page>
  <le-pli-page>…and another page</le-pli-page>
  <le-pli-page>…</le-pli-page>
</le-pli>

<script type="module">
  import 'le-pli/define';
</script>
```

The pages are the element's children. Give the book a height, or leave it out and the book takes the height its pages
need for its width.

## React

```jsx
import { useState } from 'react';
import { LePli, LePliPage } from 'le-pli/react';

export function Book() {
  const [page, setPage] = useState(0);
  return (
    <LePli page={page} onPageChange={e => setPage(e.page)} coverTitle="My book">
      <LePliPage>Anything you like</LePliPage>
      <LePliPage>…and another page</LePliPage>
    </LePli>
  );
}
```

`<LePli>` is the same book: its properties are the attributes below in camelCase, `onPageChange`, `onTurnStart` and
`onTurnEnd` are told what the element's events tell, and `ref` is the element with its methods. The pages are your own
React children. Rendered on a server, the book stands in its place before any script has loaded. React 18 and later.

## Vue, Svelte, Solid

The same book, in each framework's own manner. The framework is not installed with `le-pli`: you have it already.

```vue
<script setup>
import { ref } from 'vue';
import { LePli, LePliPage } from 'le-pli/vue';
const page = ref(0);
</script>

<template>
  <LePli v-model:page="page" cover-title="My book" @page-change="e => console.log(e.reason)">
    <LePliPage>Anything you like</LePliPage>
    <LePliPage>…and another page</LePliPage>
  </LePli>
</template>
```

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';
  let page = $state(0), book = $state();
</script>

<LePli bind:page bind:element={book} coverTitle="My book" onpagechange={e => console.log(e.reason)}>
  <LePliPage>Anything you like</LePliPage>
  <LePliPage>…and another page</LePliPage>
</LePli>
<button onclick={() => book.next()}>next</button>
```

```jsx
import { createSignal } from 'solid-js';
import { LePli, LePliPage } from 'le-pli/solid';

function Book() {
  const [page, setPage] = createSignal(0);
  return (
    <LePli page={page()} onPageChange={e => setPage(e.page)} coverTitle="My book">
      <LePliPage>Anything you like</LePliPage>
      <LePliPage>…and another page</LePliPage>
    </LePli>
  );
}
```

Vue 3.3 and later; Svelte 5.29 and later; Solid 2. Svelte's and Solid's components come as source, for your own build
to compile (`@sveltejs/vite-plugin-svelte`, `@solidjs/vite-plugin`, SvelteKit and SolidStart do). In Vue the element
itself is `bookRef.value.element`, with `next()`, `prev()` and `goToPage()` on the component as well.

Angular takes the web component as it is: add `CUSTOM_ELEMENTS_SCHEMA` to the component that uses `<le-pli>`, and
`import 'le-pli/define'`.

## What a book can be told

| Attribute | |
|---|---|
| `page` | the page it is open at, from 0 |
| `display` | `spread` (two pages, the default) or `single` |
| `paper` | `newspaper`, `book` (default), `magazine`, `card` or `hard`; a page may have its own |
| `interaction` | what a finger does: `turn` (default), `read` (a finger along the text does not turn), `select` (text can be selected) |
| `tap-to-turn` | a tap on the blank part of a page turns it |
| `scroll-through` | a finger moving up or down scrolls the site, not the book |
| `aspect` | width / height of a page: `0.75` (default) or `3/4` |
| `room` | space kept free round the pages for a lifted sheet, as CSS padding |
| `cover-title`, `cover-author`, `cover-color`, `cover-back` | a ready-made hard cover, with endpapers; `endpaper` is their colour or class |
| `cover-inset`, `cover-thickness` | how far the boards reach past the pages, and how thick they are |
| `closed-position` | a closed book lies in the middle (`center`, default) or beside the spine (`side`) |
| `page-numbers` | numbers at the foot of the pages |
| `gutter` | the shade by the spine, 0 to 1, or `none` |
| `opening` | with one page shown, how far the other half is raised, in degrees |
| `show-through`, `perspective` | how much print shows through a page; how strong the perspective is |

Pages: `<le-pli-page cover>` at both ends makes a hard-bound book of your own covers; `paper="…"` gives one page its
own paper.

Methods: `next()`, `prev()`, `goToPage(n)`. Properties: `page`, `pageCount`, `turning`. Events: `pagechange`,
`turnstart`, `turnend`.

## More

```js
import { createAutoplay } from 'le-pli/autoplay';   // a book that turns by itself, until somebody takes it over
import { BOOT_CSS, bootScript } from 'le-pli/boot'; // server-rendered pages: the book in its place before the scripts
import { createBook, createView } from 'le-pli/core'; // what the book is made of, for building your own
```

## Browsers

Current Chrome, Edge and Safari, on desktops and phones (the tests run in Chromium and WebKit on every change); Firefox
is looked at less often. WebGL 2 is needed. Where the browser can draw HTML
into a canvas itself (Chrome 157 and later) the pages are captured that way; elsewhere through an SVG image, which
cannot show content from other sites (an image without CORS headers, an iframe).

## Licence

MIT
