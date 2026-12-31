// <le-pli-page>: one page of a <le-pli>. Its content is the page. It has no shadow root and no styling of its own;
// the book sizes it from its own shadow root and tells it where it lies, which CSS sees as custom states:
// le-pli-page:state(left), :state(right), :state(current).
import { Base, upgradeProperties } from './base';

export type PagePlace = 'left' | 'right' | null;

export class LePliPageElement extends Base {
  #internals: ElementInternals | null = null;

  constructor() {
    super();
    try { this.#internals = this.attachInternals(); } catch { /* no custom states in this browser */ }
    upgradeProperties(this, ['paper', 'pasted', 'cover']);
  }

  /** This page's paper: a name from PAPERS (newspaper, book, magazine, card) or 'hard'. Unset: the book's. */
  get paper(): string | null { return this.getAttribute('paper'); }
  set paper(value: string | null) { if (value === null || value === undefined) this.removeAttribute('paper'); else this.setAttribute('paper', String(value)); }

  /**
   * A cover: the first and the last page of a hard-bound book. It is a board (as `paper="hard"`), and with one at either end
   * the boards reach a little past the pages, which are bound in between (see `cover-inset` of the book).
   */
  get cover(): boolean { return this.hasAttribute('cover'); }
  set cover(value: boolean) { this.toggleAttribute('cover', !!value); }

  /** Glued to the inside of the cover, as an endpaper is: with one page shown it is the back of the cover, not a page of its own. */
  get pasted(): boolean { return this.hasAttribute('pasted'); }
  set pasted(value: boolean) { this.toggleAttribute('pasted', !!value); }

  /**
   * Set by the book. Not for applications. Whether the page's own styles make it a plain block (`:state(block)`): the
   * book lays that one out as flow-root, which looks the same but keeps the first paragraph's margin on the page.
   */
  _fit(): void {
    const states = this.#internals?.states;
    if (!states) return;
    try { states.delete('block'); if (getComputedStyle(this).display === 'block') states.add('block'); } catch { /* an older syntax only: skip */ }
  }

  /** Set by the book. Not for applications. */
  _place(place: PagePlace): void {
    if (place) this._fit();
    const states = this.#internals?.states;
    if (!states) return;
    for (const s of ['left', 'right', 'current'] as const) {
      const on = s === 'current' ? place !== null : s === place;
      try { if (on) states.add(s); else states.delete(s); } catch { /* an older syntax only (--state): skip */ }
    }
  }
}
