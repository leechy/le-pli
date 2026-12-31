---
title: React
nav: React
lead: Два компонента, LePli и LePliPage, из того же пакета. Внутри это тот же веб-компонент, которому приданы привычки React.
order: 3
framework: true
---

## Установка

```bash
npm i le-pli
```

Компоненты лежат в `le-pli/react`. Нужен React 18 или новее.

## Книга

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

Больше ничего импортировать не нужно: `le-pli/react` сам регистрирует элементы, когда загружается в браузере.

Страницы — обычные дочерние элементы React. Книга их не перемещает и не переписывает, поэтому состояние, эффекты и обработчики событий внутри страницы работают как везде.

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

## Свойства

Каждая настройка книги — свойство компонента с тем же именем, что у атрибута, но в camelCase: `cover-title` — это `coverTitle`, `scroll-through` — `scrollThrough`. Что делает каждая, описано на странице [Книга](/ru/guide/book/).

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

`className`, `style` и любой другой атрибут HTML передаются элементу. `<LePliPage>` принимает `paper`, `cover` и `pasted`, а также всё, что принимает `<div>`.

## На какой странице открыта

`page` и `onPageChange` делают книгу управляемой, как поле ввода:

```tsx
const [page, setPage] = useState(0);

<LePli page={page} onPageChange={(change) => setPage(change.page)}>
  …
</LePli>
```

`onPageChange` вызывается при каждой смене страницы, кто бы её ни сделал: `change.reason` — `'turn'`, `'set'` или `'jump'`. Изменение `page` переносит книгу на страницу сразу, без анимации. Чтобы перевернуть как рукой, нужен ref.

## Листать из кода

Ref — это сам элемент со всеми методами:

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

## События

```tsx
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

Компоненты используют эффекты, поэтому в Next.js App Router их место в клиентском компоненте:

```tsx
'use client';

import { LePli, LePliPage } from 'le-pli/react';
```

## Листается сама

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
