// On a server (SSR) there is no HTMLElement: importing the element classes must still work there.
export const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

/** Properties a framework may have set on the element before it was upgraded: put them through their setters. */
export function upgradeProperties(el: object, names: readonly string[]): void {
  for (const name of names) {
    if (!Object.prototype.hasOwnProperty.call(el, name)) continue;
    const value = (el as Record<string, unknown>)[name];
    delete (el as Record<string, unknown>)[name];
    (el as Record<string, unknown>)[name] = value;
  }
}
