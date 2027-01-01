---
title: Angular
nav: Angular
lead: Для Angular отдельный компонент не нужен. Он работает с веб-компонентом как есть, стоит сказать ему, что это пользовательские элементы.
order: 7
framework: true
---

## Установка

```bash
npm i le-pli
```

Зарегистрируйте элементы один раз, в `main.ts`:

```ts
import 'le-pli/define';
```

## Книга

Добавьте `CUSTOM_ELEMENTS_SCHEMA` в компонент, где стоит книга. Без этого Angular не принимает незнакомые теги.

```ts
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';

@Component({
  selector: 'app-book',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <le-pli display="spread" cover-title="My book">
      @for (chapter of chapters; track chapter.id) {
        <le-pli-page>
          <h2>{{ chapter.title }}</h2>
          <p>{{ chapter.text }}</p>
        </le-pli-page>
      }
    </le-pli>
  `,
})
export class BookComponent {
  chapters = [
    { id: 1, title: 'One', text: 'A page is any markup' },
    { id: 2, title: 'Two', text: '…and so is the next' },
  ];
}
```

Страницы — обычный шаблон Angular: привязки, пайпы и компоненты внутри страницы работают как везде.

## Настройки

Настройка, которая не меняется, пишется атрибутом. Та, что зависит от данных, — привязкой к свойству, с именем в camelCase:

```html
<le-pli cover-title="My book" [display]="narrow ? 'single' : 'spread'" [scrollThrough]="narrow">
  …
</le-pli>
```

Что делает каждая настройка, описано на странице [Книга](/ru/guide/book/).

## На какой странице открыта

Привяжите свойство `page` и слушайте `pagechange`:

```ts
@Component({
  selector: 'app-book',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <le-pli [page]="page" (pagechange)="onPage($event)">
      <le-pli-page>One</le-pli-page>
      <le-pli-page>Two</le-pli-page>
    </le-pli>
  `,
})
export class BookComponent {
  page = 0;

  onPage(event: Event) {
    this.page = (event as CustomEvent<{ page: number }>).detail.page;
  }
}
```

`turnstart` и `turnend` слушаются так же.

## Листать из кода

Возьмите элемент через ссылку в шаблоне. Его тип идёт вместе с пакетом:

```ts
import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, ViewChild } from '@angular/core';
import type { LePliElement } from 'le-pli';

@Component({
  selector: 'app-book',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <le-pli #book>
      <le-pli-page>One</le-pli-page>
      <le-pli-page>Two</le-pli-page>
    </le-pli>
    <button (click)="next()">Next</button>
  `,
})
export class BookComponent {
  @ViewChild('book') book!: ElementRef<LePliElement>;

  next() {
    this.book.nativeElement.next();
  }
}
```

## Отрисовка на сервере

При серверной отрисовке Angular книга остаётся неизвестным элементом, пока не загрузится библиотека. Как поставить её на место с первой отрисовки, показано в разделе [Пока скрипт не загрузился](/ru/guide/book/#пока-скрипт-не-загрузился).
