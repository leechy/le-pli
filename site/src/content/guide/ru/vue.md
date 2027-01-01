---
title: Vue
nav: Vue
lead: Два компонента, LePli и LePliPage, из того же пакета. Внутри это тот же веб-компонент, которому приданы привычки Vue.
order: 4
framework: true
---

## Установка

```bash
npm i le-pli
```

Компоненты лежат в `le-pli/vue`. Нужен Vue 3.3 или новее.

## Книга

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

Больше ничего импортировать и настраивать не нужно: `le-pli/vue` сам регистрирует элементы, когда загружается в браузере.

Страницы остаются за Vue. Книга их не перемещает и не переписывает, поэтому состояние, директивы и обработчики событий внутри страницы работают как везде.

```vue
<LePli>
  <LePliPage v-for="chapter in chapters" :key="chapter.id">
    <h2>{{ chapter.title }}</h2>
    <p>{{ chapter.text }}</p>
  </LePliPage>
</LePli>
```

## Свойства

Каждая настройка книги — свойство компонента с тем же именем, что у атрибута: `cover-title`, `scroll-through`. В шаблоне Vue принимает и `coverTitle`. Что делает каждая, описано на странице [Книга](/ru/guide/book/).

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

`class`, `style` и любой другой атрибут передаются элементу книги. `<LePliPage>` принимает `paper`, `cover` и `pasted`.

## На какой странице открыта

`v-model:page` держит ref и книгу в согласии, в обе стороны:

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

Запись в ref переносит книгу на страницу сразу, без анимации. Чтобы перевернуть как рукой, пользуйтесь методами компонента.

## Листать из кода

У ссылки на книгу из шаблона есть `next()`, `prev()` и `goToPage()`:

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

В скрипте это обычный ref, а `element` — сам элемент `<le-pli>` со всем, что у него есть:

```js
book.value.next();
book.value.element.page = 3;
```

## События

```vue
<LePli
  @page-change="({ page, previous, reason }) => {}"
  @turn-start="({ direction, leaf }) => {}"
  @turn-end="({ direction, leaf, turned }) => {}"
>
  …
</LePli>
```

## Отрисовка на сервере

Книга, отрисованная на сервере, стоит на месте ещё до загрузки скриптов: компонент кладёт рядом с ней несколько правил CSS и маленький скрипт. Настраивать ничего не нужно.

- `:boot="false"` убирает их.
- `nonce="…"` ставится на этот стиль и этот скрипт, если его требует ваша политика безопасности содержимого.

## Листается сама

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
