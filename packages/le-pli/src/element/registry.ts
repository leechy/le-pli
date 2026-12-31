import { LePliElement } from './le-pli';
import { LePliPageElement } from './le-pli-page';

/** Registers <le-pli> and <le-pli-page> unless they already are. Call it in the browser only. */
export function define(): void {
  if (!customElements.get('le-pli-page')) customElements.define('le-pli-page', LePliPageElement);
  if (!customElements.get('le-pli')) customElements.define('le-pli', LePliElement);
}
