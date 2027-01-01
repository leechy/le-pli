---
title: Vue
nav: Vue
lead: Two components, LePli and LePliPage, from the same package. Inside they are the web component; they only give it Vue's manners.
order: 4
framework: true
---

## Install

```bash
npm i le-pli
```

The components are in `le-pli/vue`. Vue 3.3 or newer.

## A book

```vue
<script setup>
import { LePli, LePliPage } from 'le-pli/vue';
</script>

<template>
  <LePli display="spread" cover-title="My book">
    <LePliPage>A page is any template</LePliPage>
    <LePliPage>…and so is the next</LePliPage>
  </LePli>
</template>
```

There is nothing else to import or to configure: `le-pli/vue` registers the elements itself when it loads in a browser.

The pages are Vue's own. The book never moves or rewrites them, so state, directives and event handlers inside a page work as anywhere.

```vue
<LePli>
  <LePliPage v-for="chapter in chapters" :key="chapter.id">
    <h2>{{ chapter.title }}</h2>
    <p>{{ chapter.text }}</p>
  </LePliPage>
</LePli>
```

## Props

Every setting of the book is a prop, named as the attribute is: `cover-title`, `scroll-through`. In a template Vue takes `coverTitle` as well. What each one does is on [The book](/guide/book/).

```vue
<LePli
  display="single"
  paper="magazine"
  interaction="select"
  scroll-through
  page-numbers
  aspect="3/4"
  room="34px 16px"
  class="my-book"
>
  …
</LePli>
```

`class`, `style` and any other attribute go to the book's element. `<LePliPage>` takes `paper`, `cover` and `pasted`.

## The page it is open at

`v-model:page` keeps a ref in step with the book, both ways:

```vue
<script setup>
import { ref } from 'vue';
import { LePli, LePliPage } from 'le-pli/vue';

const page = ref(0);
</script>

<template>
  <LePli v-model:page="page">…</LePli>
  <p>Open at {{ page }}</p>
</template>
```

Setting the ref takes the book there at once, with no animation. To turn as a hand would, use the component's methods.

## Turning from code

A template ref on the book has `next()`, `prev()` and `goToPage()`:

```vue
<script setup>
import { ref } from 'vue';
import { LePli, LePliPage } from 'le-pli/vue';

const book = ref();
</script>

<template>
  <LePli ref="book">…</LePli>
  <button @click="book.prev()">Back</button>
  <button @click="book.next()">Next</button>
  <button @click="book.goToPage(0)">To the start</button>
</template>
```

In the script it is a ref like any other, and `element` is the `<le-pli>` element itself, with everything it has:

```js
book.value.next();
book.value.element.page = 3;
```

## Events

```vue
<LePli
  @page-change="({ page, previous, reason }) => {}"
  @turn-start="({ direction, leaf }) => {}"
  @turn-end="({ direction, leaf, turned }) => {}"
>
  …
</LePli>
```

## Rendering on a server

A book rendered on a server is in its place before any script has loaded: the component puts a few CSS rules and a small script beside the book. Nothing to set up.

- `:boot="false"` leaves them out.
- `nonce="…"` goes on that style and that script, where your content security policy asks for one.

## Turning by itself

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createAutoplay } from 'le-pli/autoplay';
import { LePli, LePliPage } from 'le-pli/vue';

const book = ref();
let autoplay;
onMounted(() => { autoplay = createAutoplay(book.value.element, { resumeAfter: 10000 }); });
onBeforeUnmount(() => autoplay?.dispose());
</script>

<template>
  <LePli ref="book">…</LePli>
</template>
```
