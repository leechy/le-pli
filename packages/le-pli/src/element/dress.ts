// What a book can be given ready-made: a hard cover from a title, an author and a colour, its endpapers, page numbers.
// The covers are pages like any other, added to the book's children (first and last; the author's own are not touched),
// so that the document's styles and classes reach them. Every rule here has no weight (:where): any style wins over it.
import type { LePliPageElement } from './le-pli-page';

export interface Cover {
  title: string | null; author: string | null; color: string | null;
  /** The colour round the endpapers, front and back, where it is not the cover's `color` (taken from a picture, say). */
  lining?: [string | null, string | null];
  /** The text on the back of the book. */
  back: string | null;
  /** A colour, or the class (or classes) of the paper glued inside the covers. */
  endpaper: string | null;
}

const COLOR = '#26364f', STYLE_ID = 'le-pli-dress';
const STYLE = `
:where(.le-pli-cover, .le-pli-endpaper) { box-sizing: border-box; overflow: hidden;
  background: repeating-linear-gradient(0deg, rgb(255 255 255 / .03) 0 1px, transparent 1px 3px) var(--le-pli-cover-color, ${COLOR}) }
:where(.le-pli-cover) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1em; padding: 3em; text-align: center;
  color: var(--le-pli-cover-ink, var(--le-pli-auto-ink)); font: calc(var(--le-pli-page-width, 400px) * .03)/1.35 var(--le-pli-cover-font, Georgia, 'Times New Roman', serif);
  outline: .1em solid currentColor; outline-offset: -1.1em }
:where(.le-pli-cover-title) { font-size: 2.7em; line-height: 1.12; font-weight: 700; text-wrap: balance }
:where(.le-pli-cover-author) { font-size: 1.15em; font-style: italic; opacity: .85 }
:where(.le-pli-cover-text) { white-space: pre-line; max-width: 24em; opacity: .9 }
:where(.le-pli-endpaper-sheet) { position: absolute; inset: var(--le-pli-inset, 0px);
  background: var(--le-pli-endpaper-color, color-mix(in srgb, var(--le-pli-cover-color, ${COLOR}) 24%, #efe4cc)) }
:where(.le-pli-endpaper-front > .le-pli-endpaper-sheet) { right: 0 }
:where(.le-pli-endpaper-back > .le-pli-endpaper-sheet) { left: 0 }
:where(le-pli-page)::after { content: var(--le-pli-number); position: absolute; bottom: var(--le-pli-number-bottom, 3.5%); left: 8%; right: 8%;
  text-align: var(--le-pli-number-align, var(--le-pli-number-side)); color: var(--le-pli-number-color, rgb(60 45 25 / .65));
  font: calc(var(--le-pli-page-width, 400px) * .024)/1 var(--le-pli-number-font, Georgia, 'Times New Roman', serif); pointer-events: none }
`;

/** The rules go where the pages are: the document, or the shadow root of a component the book is in. */
export function addStyles(near: Element): void {
  const root = near.getRootNode(), into = root instanceof ShadowRoot ? root : near.ownerDocument.head;
  if (into.querySelector(`#${STYLE_ID}`)) return;
  const style = near.ownerDocument.createElement('style'); style.id = STYLE_ID; style.textContent = STYLE; into.prepend(style);
}

/** Gold on a dark cover, dark brown on a light one. */
function inkOn(color: string, doc: Document): string {
  const c = doc.createElement('canvas'); c.width = c.height = 1;
  const x = c.getContext('2d'); if (!x) return '#e8c98a';
  x.fillStyle = COLOR; x.fillStyle = color; x.fillRect(0, 0, 1, 1);
  const [r, g, b] = x.getImageData(0, 0, 1, 1).data; return 0.299 * r + 0.587 * g + 0.114 * b < 140 ? '#ecd096' : '#3a2a1e';
}

/** The pages of a cover, kept up to date with what was asked for. */
/** `own`: the author's covers, with only the endpapers made here. */
export interface Dress { front: LePliPageElement[]; blank: LePliPageElement; back: LePliPageElement[]; update(cover: Cover): void }

export function makeCover(doc: Document): Dress {
  const page = (className: string, attribute: string): LePliPageElement => { const p = doc.createElement('le-pli-page') as LePliPageElement; p.className = className; if (attribute) p.setAttribute(attribute, ''); return p; };
  const part = (into: Element, className: string): HTMLElement => { const e = doc.createElement('div'); e.className = className; into.append(e); return e; };
  const cover = page('le-pli-cover le-pli-cover-front', 'cover'), title = part(cover, 'le-pli-cover-title'), author = part(cover, 'le-pli-cover-author');
  const last = page('le-pli-cover le-pli-cover-back', 'cover'), text = part(last, 'le-pli-cover-text');
  const inside = page('le-pli-endpaper le-pli-endpaper-front', 'pasted'), outside = page('le-pli-endpaper le-pli-endpaper-back', 'pasted');
  const sheets = [part(inside, 'le-pli-endpaper-sheet'), part(outside, 'le-pli-endpaper-sheet')];
  const say = (e: HTMLElement, s: string | null): void => { if (e.textContent !== (s ?? '')) e.textContent = s ?? ''; e.hidden = !s; };
  return {
    front: [cover, inside], blank: page('le-pli-blank', ''), back: [outside, last],
    update(c) {
      say(title, c.title); say(author, c.author); say(text, c.back);
      const color = c.color || COLOR, ink = inkOn(color, doc);
      const [front, back] = c.lining ?? [null, null];
      for (const [p, own] of [[cover, null], [inside, front], [outside, back], [last, null]] as const) { p.style.setProperty('--le-pli-cover-color', own ?? color); p.style.setProperty('--le-pli-auto-ink', ink); }
      // A colour is a colour; anything else names a class, whose background may be whatever it likes.
      const plain = !!c.endpaper && CSS.supports('color', c.endpaper);
      for (const s of sheets) {
        s.className = `le-pli-endpaper-sheet${c.endpaper && !plain ? ` ${c.endpaper.replace(/\./g, ' ').trim()}` : ''}`;
        if (plain) s.style.setProperty('--le-pli-endpaper-color', c.endpaper); else s.style.removeProperty('--le-pli-endpaper-color');
      }
    },
  };
}
