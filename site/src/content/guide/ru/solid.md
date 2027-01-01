---
title: Solid
nav: Solid
lead: Два компонента, LePli и LePliPage, из того же пакета. Внутри это тот же веб-компонент, которому приданы привычки Solid.
order: 6
framework: true
---

## Установка

```bash
npm i le-pli
```

Компоненты лежат в `le-pli/solid`. Нужен Solid 2: `solid-js` и `@solidjs/web`.

Они поставляются исходниками JSX, и компилирует их ваша собственная сборка: `@solidjs/vite-plugin` и SolidStart делают это сами.

## Книга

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

Больше ничего импортировать не нужно: `le-pli/solid` сам регистрирует элементы, когда загружается в браузере.

Страницы остаются за Solid. Книга их не перемещает и не переписывает, поэтому сигналы и обработчики событий внутри страницы работают как везде.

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

## Свойства

Каждая настройка книги — свойство компонента с тем же именем, что у атрибута, но в camelCase: `cover-title` — это `coverTitle`, `scroll-through` — `scrollThrough`. Что делает каждая, описано на странице [Книга](/ru/guide/book/).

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

`class`, `style` и любой другой атрибут передаются элементу книги. `<LePliPage>` принимает `paper`, `cover` и `pasted`.

## На какой странице открыта

`page` и `onPageChange` держат сигнал и книгу в согласии:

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

`onPageChange` вызывается при каждой смене страницы, кто бы её ни сделал: `change.reason` — `'turn'`, `'set'` или `'jump'`. Изменение `page` переносит книгу на страницу сразу, без анимации. Чтобы перевернуть как рукой, нужен ref.

## Листать из кода

Ref — это сам элемент `<le-pli>` со всеми методами:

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

## События

```jsx
<LePli
  onPageChange={({ page, previous, reason }) => {}}
  onTurnStart={({ direction, leaf }) => {}}
  onTurnEnd={({ direction, leaf, turned }) => {}}
>
  …
</LePli>
```

## Отрисовка на сервере

Книга, отрисованная на сервере, стоит на месте ещё до загрузки скриптов: компонент кладёт рядом с ней несколько правил CSS и маленький скрипт. Настраивать ничего не нужно.

- `boot={false}` убирает их.
- `nonce="…"` ставится на этот стиль и этот скрипт, если его требует ваша политика безопасности содержимого.

## Листается сама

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
