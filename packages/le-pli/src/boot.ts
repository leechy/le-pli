// The book in its place before this library has loaded: a page rendered on a server shows <le-pli> as an unknown element
// until the scripts arrive, and without this its pages lie one under another, then jump into a book. A few rules (BOOT_CSS)
// and a small script to put in the page right after the book (bootScript()) give the book its box and show the open pages
// exactly where they will lie. Once the element is defined neither does anything: every rule here is for `:not(:defined)`.
//
// What is there before the library: the box, the open pages of a book without boards, a cover of the author's own, the
// shade by the spine, and for a cover made from attributes a board of its colour. What comes with the library: that
// cover's words, page numbers, the boards round the pages (such a book shows nothing but at its cover), the other half
// standing beside one page.
import { GUTTER, GUTTER_TINT, GUTTER_WIDTH } from './render/gutter';
import { boot, type BootConfig } from './element/boot-fn';
import { BOOT_FN } from './element/boot-text';

/** Rules for the document (or the shadow root the book is in). They weigh nothing: any style of the page's own wins. */
export const BOOT_CSS = `
:where(le-pli:not(:defined)) { display: block; position: relative; overflow: hidden }
:where(le-pli[hidden]:not(:defined)) { display: none }
le-pli:not(:defined):not([data-le-pli-boot]) > * { display: none !important }
`;

const CONFIG: BootConfig = { gutter: GUTTER, tint: GUTTER_TINT, gutterWidth: GUTTER_WIDTH, board: '#26364f' };

/**
 * The text of a script that lays out the books before it in the page: `<script>${bootScript()}</script>`, after each book.
 * (The function's text is kept as written, not taken from the running code: a build may have changed that into
 * something that no longer stands alone.)
 */
export function bootScript(): string { return `(${BOOT_FN})(${JSON.stringify(CONFIG)})`; }
/** The same done here and now: for a page built in the browser before `define()` is called. */
export function bootNow(): void { if (typeof document !== 'undefined') boot(CONFIG); }
