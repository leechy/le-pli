---
title: Электронные книги
nav: Электронные книги
lead: EPUB в книге, которая листается как бумажная. Второй пакет, le-pli-foliate, открывает файл и верстает текст; le-pli переворачивает страницы.
order: 3
---

Сам le-pli ничего не знает о файлах книг: он переворачивает страницы, которые ему дали. Чтобы открыть EPUB, нужно что-то, что прочитает файл и разобьёт текст на страницы. `le-pli-foliate` делает это с помощью [foliate-js](https://github.com/johnfactotum/foliate-js), движка читалки Foliate.

## Установка

```bash
npm i le-pli le-pli-foliate
```

Автор не публикует foliate-js в npm, поэтому пакет берёт его из репозитория автора на GitHub. Для установки нужен доступ к github.com, но не нужны ни git, ни учётная запись.

## Открыть книгу

```html
<le-pli cover-title="My book" page-numbers style="height: 90vh"></le-pli>

<script type="module">
  import 'le-pli/define';
  import { openBook } from 'le-pli-foliate';

  const el = document.querySelector('le-pli');
  const book = await openBook(el, './book.epub');
</script>
```

Книга открывается, как только готовы первые страницы; остальное верстается, пока её читают.

Текст нарезается под тот размер страниц, который есть у книги. В читалке книга обычно занимает всё окно, для этого в примере и задана высота. Обложка, форзацы и номера страниц — обычные атрибуты элемента, как у любой книги: смотрите страницу [Книга](/ru/guide/book/).

Читаются EPUB и всё остальное, что умеет foliate-js: MOBI и AZW3, FB2, CBZ. PDF не читается.

## Файл, выбранный читателем

Источник — адрес или файл: `File` либо `Blob`. Файл не покидает браузер.

```js
let book;

document.querySelector('input[type=file]').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  book?.dispose();
  book = await openBook(el, file);
});
```

## Оглавление

`book.toc` — оглавление книги: у каждого пункта есть `label`, `href` и, возможно, `subitems`. `book.goTo()` пролистывает книгу до нужного места.

```js
for (const item of book.toc) {
  const button = document.createElement('button');
  button.textContent = item.label;
  button.onclick = () => book.goTo(item.href);
  contents.append(button);
}
```

## Где сейчас читатель

`book.location` говорит, где открыта книга: `page` и `pageCount`, `fraction` (какая часть книги позади, от 0 до 1), `tocItem` (глава) и `cfi` — само место. `cfi` остаётся верным при любом размере страницы и шрифта, поэтому сохранять нужно именно его.

```js
const book = await openBook(el, './book.epub', {
  start: localStorage.getItem('my-book') ?? undefined,
  onrelocate: (location) => {
    localStorage.setItem('my-book', location.cfi);
    status.textContent = `${Math.round(location.fraction * 100)} %`;
  },
});
```

`onrelocate` вызывается каждый раз, когда читатель оказался в другом месте. `location` равно `null`, пока открыта страница, не принадлежащая книге, например обложка.

## Шрифт читателя

```js
await book.setStyles('html { font-size: 120% !important }');
```

Книга верстается заново, а читатель остаётся на тех же словах. То же происходит, когда меняется размер окна.

Стили и поля можно задать сразу при открытии. Поля задаются в долях ширины страницы.

```js
const book = await openBook(el, './book.epub', {
  styles: 'html { font-size: 110% !important }',
  margins: { side: 0.1, top: 0.08, bottom: 0.1 },
});
```

## Закрыть книгу

```js
book.dispose();
```

Страницы книги убираются из `<le-pli>`, файл освобождается. Делайте это перед тем, как открыть в том же элементе другую книгу.

## Во фреймворке

`openBook` нужен сам элемент `<le-pli>`. Его даёт каждый компонент: `ref` в React и Solid, `bind:element` в Svelte, `element` у ссылки из шаблона во Vue. Открывайте книгу, когда компонент смонтирован, и закрывайте её, когда он уходит.

## Что попадает на вашу страницу

Разметка книги вставляется в вашу страницу, поэтому сначала она очищается: скрипты, фреймы, формы, атрибуты `on…` и адреса со скриптами вырезаются, и ничего извне книги не загружается.

Сайту с политикой безопасности содержимого нужно разрешить `blob:` для фреймов, стилей, картинок и шрифтов.

## Чего пока нет

- Сносок, поиска, колонтитулов.
- Книг, которые листаются справа налево.
- Пакет проверен на книгах, собранных для его тестов, но не на книгах из магазинов и библиотек, и не на телефонах.

## Собственный разбор книги

`le-pli-foliate` — один из способов, но не единственный. Наполнить книгу может всё, что умеет выдать страницу HTML: библиотека для Markdown, ваш собственный разбор формата, сервер, который присылает страницы.

```js
for (const html of pagesFromYourParser) {
  const page = document.createElement('le-pli-page');
  page.innerHTML = html;
  el.append(page);
}
```

Книга следит за своими дочерними элементами: добавленные и убранные страницы учитываются сразу. [Пример с разбором книги](/ru/examples/parser/) — небольшая читалка такого рода, вместе с исходником.
