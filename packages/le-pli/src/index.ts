// le-pli: the book, <le-pli> and <le-pli-page>. Importing this registers nothing: import 'le-pli/define' for that.
// What the book is made of (paper, capture, renderer, view) is in 'le-pli/core'; turning by itself in 'le-pli/autoplay';
// the book in its place before this has loaded in 'le-pli/boot'.
export { LePliElement } from './element/le-pli';
export { LePliPageElement } from './element/le-pli-page';
export type { PagePlace } from './element/le-pli-page';
export { define } from './element/registry';
export type { Direction, Display, Hand, Interaction, JumpOptions, Look, Section } from './core';

declare global {
  interface HTMLElementTagNameMap {
    'le-pli': import('./element/le-pli').LePliElement;
    'le-pli-page': import('./element/le-pli-page').LePliPageElement;
  }
}
