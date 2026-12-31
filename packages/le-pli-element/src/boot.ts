// The book in its place before this library has loaded: a page rendered on a server shows <le-pli> as an unknown element
// until the scripts arrive, and without this its pages lie one under another, then jump into a book. A few rules (BOOT_CSS)
// and a small script to put in the page right after the book (bootScript()) give the book its box and show the open pages
// exactly where they will lie. Once the element is defined neither does anything: every rule here is for `:not(:defined)`.
//
// What is there before the library: the box, the open pages of a book without boards, a cover of the author's own, the
// shade by the spine, and for a cover made from attributes a board of its colour. What comes with the library: that
// cover's words, page numbers, the boards round the pages (such a book shows nothing but at its cover), the other half
// standing beside one page.
import { GUTTER, GUTTER_TINT, GUTTER_WIDTH } from 'le-pli';

/** Rules for the document (or the shadow root the book is in). They weigh nothing: any style of the page's own wins. */
export const BOOT_CSS = `
:where(le-pli:not(:defined)) { display: block; position: relative; overflow: hidden }
:where(le-pli[hidden]:not(:defined)) { display: none }
le-pli:not(:defined):not([data-le-pli-boot]) > * { display: none !important }
`;

interface BootConfig { gutter: Record<string, number>; tint: readonly number[]; gutterWidth: number; board: string }

/**
 * Lays out every book not yet laid out. It goes into the page as text (see bootScript), so it stands alone: nothing from
 * outside it, and no syntax a build would need a helper for. Its arithmetic is layoutBook's and the element's own; the
 * tests hold the two together (tests/element/boot.spec.ts).
 */
export function boot(cfg: BootConfig): void {
  var books = document.querySelectorAll('le-pli:not(:defined):not([data-le-pli-boot])');
  for (var b = 0; b < books.length; b++) one(books[b] as HTMLElement);

  function lengths(value: string | number): number[] {
    if (typeof value === 'number') { var v = isFinite(value) && value > 0 ? value : 0; return [v, v, v, v]; }
    var parts = value.trim().split(/\s+/).filter(Boolean).map(function (p) { return /^-?\d*\.?\d+(px)?$/.test(p) ? Math.max(0, parseFloat(p)) : NaN; });
    if (parts.length < 1 || parts.length > 4 || parts.some(isNaN)) return [0, 0, 0, 0];
    var top = parts[0], right = parts.length > 1 ? parts[1] : top, bottom = parts.length > 2 ? parts[2] : top, left = parts.length > 3 ? parts[3] : right;
    return [top, right, bottom, left];
  }
  function ratio(value: string | null): number {
    var m = /^\s*(\d*\.?\d+)\s*(?:\/\s*(\d*\.?\d+))?\s*$/.exec(value || ''), v = m ? Number(m[1]) / (m[2] === undefined ? 1 : Number(m[2])) : NaN;
    return v > 0 && isFinite(v) ? v : 0.75;
  }

  function one(el: HTMLElement): void {
    var W = el.offsetWidth, H = el.offsetHeight;
    if (!W) return; // not shown: the element lays itself out when it is
    var pages: Element[] = [];
    for (var i = 0; i < el.children.length; i++) if (el.children[i].localName === 'le-pli-page') pages.push(el.children[i]);
    var n = pages.length;
    var has = function (k: number, name: string): boolean { return k >= 0 && k < n && pages[k].hasAttribute(name); };
    var spread = el.getAttribute('display') !== 'single', centred = el.getAttribute('closed-position') !== 'side';
    var style = getComputedStyle(el), aspect = ratio(el.getAttribute('aspect'));
    var room = lengths(el.getAttribute('room') || style.getPropertyValue('--le-pli-room').trim() || 0);

    // A cover made from attributes, or the author's own; with either the boards are larger than the leaves.
    var own = n > 2 && has(0, 'cover') && has(n - 1, 'cover');
    var made = !own && ['cover-title', 'cover-author', 'cover-color', 'cover-back'].some(function (a) { return el.hasAttribute(a); });
    var lined = own && has(1, 'pasted') && has(n - 2, 'pasted'), bare = own && !has(1, 'pasted') && !has(n - 2, 'pasted');
    var bound = made || bare || (lined && n > 4);
    var m = /^\s*(\d*\.?\d+)\s*(%|px)?\s*$/.exec(el.getAttribute('cover-inset') || '');
    var px = !bound || !m || m[2] === '%' ? 0 : Math.max(0, Math.round(Number(m[1])));
    var share = !bound ? 0 : !m ? 0.025 : m[2] === '%' ? Math.max(0, Math.min(0.2, Number(m[1]) / 100)) : 0;

    // (layoutBook)
    var across = spread ? 2 : 1, auto = H === 0;
    var width = Math.max(0, W - room[3] - room[1]), deep = auto ? Infinity : Math.max(0, H - room[0] - room[2]);
    var leaf = Math.max(0, Math.floor(Math.min((width / across - px) / (1 + share), (deep - 2 * px) / (1 / aspect + 2 * share)) + 1e-6));
    var inset = leaf ? px + Math.round(leaf * share) : 0, pw = leaf + inset, ph = Math.round(leaf / aspect) + 2 * inset;
    var height = auto ? ph + room[0] + room[2] : H;
    var left = Math.floor(room[3] + Math.max(0, width - pw * across) / 2);
    var spine = spread ? left + pw : left, top = Math.floor(room[0] + Math.max(0, height - room[0] - room[2] - ph) / 2);

    // Which pages lie open. A book with boards shows only its cover here: beyond it the boards are seen round the pages.
    var at = Math.max(0, Math.min(Math.max(0, n - 1), Math.round(Number(el.getAttribute('page'))) || 0));
    var l = -1, r = -1, board = false;
    if (made) board = at === 0;
    else if (bound) { if (at === 0) r = 0; }
    else if (spread) { var s = Math.ceil(at / 2); l = 2 * s - 1 < n ? 2 * s - 1 : -1; r = 2 * s < n ? 2 * s : -1; }
    else if (!(at % 2 === 1 && (has(at, 'pasted') || has(at - 1, 'pasted')))) r = at;
    var nothing = (made || bound) && at > 0;
    // Closed, a book lies in the middle (offCentre).
    var front = made || bound ? (at === 0 ? 1 : 0) : l < 0 ? 1 : 0, back = !made && !bound && n % 2 === 0 && r < 0 ? 1 : 0;
    var shift = spread && centred && !nothing ? Math.round(((back - front) / 2) * pw) : 0;
    var leftX = spine - pw + shift, rightX = spine + shift;

    var id = String(((window as unknown as { lePliBoot?: number }).lePliBoot = ((window as unknown as { lePliBoot?: number }).lePliBoot || 0) + 1));
    var S = 'le-pli[data-le-pli-boot="' + id + '"]:not(:defined)', css = '';
    var nth = function (k: number): string { return 'le-pli-page:nth-of-type(' + (k + 1) + ')'; };
    if (auto) css += S + '{min-height:' + height + 'px}';
    var open = [l, r].filter(function (k) { return k >= 0; });
    css += S + '>' + (open.length ? ':not(' + open.map(nth).join(',') + ')' : '*') + '{display:none!important}';
    open.forEach(function (k) {
      // A cover and what is glued to it are as large as the board; a leaf is smaller, and lies in from its edges.
      var whole = has(k, 'cover') || has(k, 'pasted'), x = (k === l ? leftX + (whole ? 0 : inset) : rightX), y = top + (whole ? 0 : inset);
      css += S + '>' + nth(k) + '{position:absolute!important;left:0!important;top:0!important;transform:translate(' + x + 'px,' + y + 'px)!important}';
      css += ':where(' + S + ')>:where(' + nth(k) + '){display:flow-root;box-sizing:border-box;overflow:hidden;width:' + (whole ? pw : pw - inset) + 'px;height:' + (whole ? ph : ph - 2 * inset) + 'px}';
    });
    // The shade by the spine, as dark as the paper of each page makes it.
    var paper = function (k: number): string | null { return k < 0 || k >= n ? null : pages[k].getAttribute('paper') || (pages[k].hasAttribute('cover') ? 'hard' : null); };
    var given = el.getAttribute('gutter') || style.getPropertyValue('--le-pli-gutter').trim();
    var said = given === 'none' ? 0 : given === '' || !isFinite(Number(given)) ? null : Math.max(0, Math.min(1, Number(given)));
    var shade = function (k: number): number {
      if (k < 0) return 0;
      var first = spread ? 2 * Math.floor(k / 2) : k, a = paper(first), other = spread ? paper(first + 1) : null;
      if (a === 'hard' || other === 'hard' || has(k, 'pasted')) return 0;
      if (said !== null) return said;
      var name = a || other || el.getAttribute('paper') || 'book', of = cfg.gutter[name];
      return of === undefined ? cfg.gutter[el.getAttribute('paper') || 'book'] || cfg.gutter.book || 0 : of;
    };
    var fold = function (k: number, pseudo: string, x: number, to: string): void {
      var dark = shade(k); if (!dark) return;
      css += S + pseudo + '{content:"";position:absolute;z-index:1;left:0;top:' + (top + inset) + 'px;width:' + pw + 'px;height:' + (ph - 2 * inset) + 'px;transform:translateX(' + x + 'px);pointer-events:none;'
        + 'background:linear-gradient(to ' + to + ',rgb(' + cfg.tint.join(' ') + ' / ' + dark + '),rgb(' + cfg.tint.join(' ') + ' / 0) ' + cfg.gutterWidth * 100 + '%)}';
    };
    fold(l, '::before', leftX, 'left'); fold(r, '::after', rightX, 'right');
    if (board) {
      var colour = el.getAttribute('cover-color') || '';
      if (!colour || !window.CSS || !CSS.supports('color', colour)) colour = cfg.board;
      css += S + '::after{content:"";position:absolute;left:0;top:0;width:' + pw + 'px;height:' + ph + 'px;transform:translate(' + rightX + 'px,' + top + 'px);'
        + 'background:repeating-linear-gradient(0deg,rgb(255 255 255 / .03) 0 1px,transparent 1px 3px) ' + colour + '}';
    }
    var sheet = document.createElement('style'); sheet.textContent = css;
    (document.head || document.documentElement).appendChild(sheet);
    el.setAttribute('data-le-pli-boot', id);
    // A page its own styles make a plain block is laid out as flow-root (see LePliPageElement._fit).
    var more = '';
    open.forEach(function (k) { if (getComputedStyle(pages[k]).display === 'block') more += S + '>' + nth(k) + '{display:flow-root!important}'; });
    if (more) sheet.textContent = css + more;
  }
}

const CONFIG: BootConfig = { gutter: GUTTER, tint: GUTTER_TINT, gutterWidth: GUTTER_WIDTH, board: '#26364f' };

/** The text of a script that lays out the books before it in the page: `<script>${bootScript()}</script>`, after each book. */
export function bootScript(): string { return `(${boot.toString()})(${JSON.stringify(CONFIG)})`; }
/** The same done here and now: for a page built in the browser before `define()` is called. */
export function bootNow(): void { if (typeof document !== 'undefined') boot(CONFIG); }
