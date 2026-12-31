---
title: Angular
nav: Angular
lead: Angular needs no component of its own. It takes the web component as it is, once you tell it the tags are custom elements.
order: 4
framework: true
---

## Install

```bash
npm i le-pli
```

Register the elements once, in `main.ts`:

```ts
import 'le-pli/define';
```

## A book

Add `CUSTOM_ELEMENTS_SCHEMA` to the component that uses the book. Without it Angular refuses tags it does not know.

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

The pages are Angular's own template: bindings, pipes and components inside a page work as anywhere.

## Settings

A setting that never changes is an attribute. One that follows your data is a property binding, with the name in camelCase:

```html
<le-pli cover-title="My book" [display]="narrow ? 'single' : 'spread'" [scrollThrough]="narrow">
  …
</le-pli>
```

What each setting does is on [The book](/guide/book/).

## The page it is open at

Bind the `page` property, and listen to `pagechange`:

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

`turnstart` and `turnend` are listened to in the same way.

## Turning from code

Take the element with a template reference. Its type comes with the package:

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

## Rendering on a server

With Angular's server rendering the book is an unknown element until the library loads. [Before the script has loaded](/guide/book/#before-the-script-has-loaded) shows how to put it in its place from the first paint.
