---
title: Начало работы
nav: Начало работы
lead: Один пакет, одна строка импорта, и книга становится обычной разметкой. Эта страница доведёт до первой книги, которая листается.
order: 1
---

## Установка

```bash
npm i le-pli
```

Пакет один. Книга для фреймворка лежит в том же пакете отдельным входом (`le-pli/react`), а не отдельным пакетом, поэтому команда у всех одинаковая.

## Первая книга

Импортируйте `le-pli/define` один раз, в любом месте приложения. Он регистрирует два элемента: `<le-pli>` — книгу и `<le-pli-page>` — страницу.

```js
import 'le-pli/define';
```

После этого книга пишется разметкой:

```html
<le-pli>
  <le-pli-page>A page is any markup</le-pli-page>
  <le-pli-page>…and so is the next</le-pli-page>
  <le-pli-page>Text, pictures, links</le-pli-page>
  <le-pli-page>Anything your CSS can lay out</le-pli-page>
</le-pli>
```

Это уже рабочая книга: две страницы лежат рядом, и страница переворачивается, если потянуть её через корешок.

Если хотите сами выбрать момент регистрации элементов, импортируйте функцию:

```js
import { define } from 'le-pli';

define();
```

## Без сборщика

Собирать ничего не нужно. Пакет состоит из обычных ES-модулей, поэтому страница может взять его прямо с CDN:

```html
<!doctype html>
<script type="module" src="https://cdn.jsdelivr.net/npm/le-pli@0.2.0/dist/define.js"></script>

<le-pli>
  <le-pli-page>A page is any markup</le-pli-page>
  <le-pli-page>…and so is the next</le-pli-page>
</le-pli>
```

Это вся страница целиком. Версия в адресе указана намеренно: страница с закреплённой версией продолжит работать, когда выйдет следующая.

Остальные входы пакета лежат файлами в той же папке, например `autoplay.js`:

```html
<script type="module">
  import { createAutoplay } from 'https://cdn.jsdelivr.net/npm/le-pli@0.2.0/dist/autoplay.js';

  createAutoplay(document.querySelector('le-pli'));
</script>
```

## Размер

`<le-pli>` — блочный элемент: он занимает ширину места, куда его поставили. Высоту он считает сам по форме страницы, поэтому обычно достаточно задать ширину.

```css
le-pli {
  max-inline-size: 900px;
  margin-inline: auto;
}
```

Страница по умолчанию имеет три части в ширину на четыре в высоту. Это меняет `aspect`:

```html
<le-pli aspect="1/1">…</le-pli>
```

Если в CSS задана и высота, страницы вписываются в заданный прямоугольник.

## Оформление страниц

Страница — это ваш HTML, и оформляет её ваш CSS. Сама библиотека ничего не добавляет: ни отступов, ни фона, ни шрифта.

```css
le-pli-page {
  padding: 2.5em;
  background: #fffdf8;
  color: #3a3129;
  font: 17px/1.6 Georgia, serif;
}
```

Пока страница лежит, это настоящая страница: текст выделяется, ссылки работают. Пока она переворачивается, le-pli показывает её снимок, изогнутый как бумага. Чтобы снимок совпадал со страницей, держитесь двух правил:

- Шрифт и цвет задавайте на самом `le-pli-page`. Не рассчитывайте на то, что страница унаследует их от `<body>`.
- Отступы задавайте в `em` или `px`. Проценты и единицы окна (`vw`, `vh`) на снимке могут получиться другими.

## TypeScript

Типы идут вместе с пакетом. Если `le-pli` где-то импортирован, `document.querySelector('le-pli')` возвращает `LePliElement` со всеми свойствами и методами.

```ts
import type { LePliElement } from 'le-pli';

const book = document.querySelector('le-pli')!;
book.next();
```

## С фреймворком

- **React**: в `le-pli/react` есть компоненты `<LePli>` и `<LePliPage>`. Смотрите страницу [React](/ru/guide/react/).
- **Angular**: Angular работает с элементом как есть. Смотрите страницу [Angular](/ru/guide/angular/).
- **Vue, Svelte, Solid**: компоненты для них скоро появятся, тоже как входы этого же пакета. До тех пор элемент работает в каждом из них так же, как в обычном HTML: импортируйте `le-pli/define` и пишите теги. Во Vue нужно сказать компилятору, что это пользовательские элементы:

```js
// vite.config.js
vue({
  template: {
    compilerOptions: { isCustomElement: (tag) => tag.startsWith('le-pli') },
  },
})
```

Всё, что умеет книга, описано на следующей странице: [Книга](/ru/guide/book/).
