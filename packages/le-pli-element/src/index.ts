// le-pli-element: <le-pli> and <le-pli-page>. Importing this registers nothing; import 'le-pli-element/define' for that.
export { LePliElement } from './le-pli';
export { LePliPageElement } from './le-pli-page';
export type { PagePlace } from './le-pli-page';
export { define } from './registry';
export { BOOT_CSS, bootNow, bootScript } from './boot';

declare global {
  interface HTMLElementTagNameMap {
    'le-pli': import('./le-pli').LePliElement;
    'le-pli-page': import('./le-pli-page').LePliPageElement;
  }
}
