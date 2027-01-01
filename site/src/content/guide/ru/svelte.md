---
title: Svelte
nav: Svelte
lead: Два компонента, LePli и LePliPage, из того же пакета. Внутри это тот же веб-компонент, которому приданы привычки Svelte.
order: 5
framework: true
---

## Установка

```bash
npm i le-pli
```

Компоненты лежат в `le-pli/svelte`. Нужен Svelte 5.29 или новее.

Они поставляются исходниками Svelte, и компилирует их ваша собственная сборка: `@sveltejs/vite-plugin-svelte` и SvelteKit делают это сами.

## Книга

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';
</script>

<LePli display="spread" coverTitle="My book">
  <LePliPage>A page is any markup</LePliPage>
  <LePliPage>…and so is the next</LePliPage>
</LePli>
```

Больше ничего импортировать не нужно: `le-pli/svelte` сам регистрирует элементы, когда загружается в браузере.

Страницы остаются за Svelte. Книга их не перемещает и не переписывает, поэтому состояние и обработчики событий внутри страницы работают как везде.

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

## Свойства

Каждая настройка книги — свойство компонента с тем же именем, что у атрибута, но в camelCase: `cover-title` — это `coverTitle`, `scroll-through` — `scrollThrough`. Что делает каждая, описано на странице [Книга](/ru/guide/book/).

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

`class`, `style` и любой другой атрибут передаются элементу книги. `<LePliPage>` принимает `paper`, `cover` и `pasted`.

## На какой странице открыта

`bind:page` держит ваше состояние и книгу в согласии, в обе стороны:

```svelte
<script>
  import { LePli, LePliPage } from 'le-pli/svelte';

  let page = $state(0);
</script>

<LePli bind:page>…</LePli>
<p>Open at {page}</p>
```

Запись переносит книгу на страницу сразу, без анимации. Чтобы перевернуть как рукой, пользуйтесь методами элемента.

## Листать из кода

`bind:element` даёт сам элемент `<le-pli>` со всеми методами:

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

## События

Каждое — функция, которой передаются подробности события:

```svelte
<LePli
  onpagechange={({ page, previous, reason }) => {}}
  onturnstart={({ direction, leaf }) => {}}
  onturnend={({ direction, leaf, turned }) => {}}
>
  …
</LePli>
```

## Отрисовка на сервере

Книга, отрисованная на сервере, стоит на месте ещё до загрузки скриптов: компонент кладёт рядом с ней несколько правил CSS и маленький скрипт. Настраивать ничего не нужно.

- `boot={false}` убирает их.
- `nonce="…"` ставится на этот стиль и этот скрипт, если его требует ваша политика безопасности содержимого.

## Листается сама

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
