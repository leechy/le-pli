// A section as laid out by foliate, taken over from its iframe: a copy of its document, with its styles as they applied
// there, what is on each page of it, and a page made of it: a window onto the copy.
import type { Geometry, Setting } from './foliate';
import { cleanCss } from './sanitize';

const EMPTY = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E';
const PICTURES = 'img, video, audio';
const REPLACED = new Set(['img', 'svg', 'video', 'audio', 'math', 'hr', 'input', 'canvas']);

/** A place in a section's text: a node of the copy, and how far into it. */
export interface Place { node: Node; offset: number }

/** The book's fonts under names of their own, in the site's document: fonts do not load from inside a shadow root. */
export class Fonts {
  static #count = 0;
  readonly #prefix = `lpf${++Fonts.#count}-`;
  readonly #sheet = new CSSStyleSheet();
  readonly #known = new Set<string>();
  readonly #names = new Set<string>();
  constructor() { document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.#sheet]; }

  async add(faces: { family: string; css: string }[]): Promise<void> {
    let fresh = false;
    for (const { family, css } of faces) {
      this.#names.add(family.toLowerCase());
      if (this.#known.has(css)) continue;
      this.#known.add(css); fresh = true;
      this.#sheet.insertRule(this.rename(css), this.#sheet.cssRules.length);
    }
    if (fresh) await Promise.all([...document.fonts].filter(f => f.family.includes(this.#prefix) && f.status === 'unloaded').map(f => f.load().catch(() => null)));
  }
  /**
   * The names in style text. The book's fonts get their own; so do the site's, to be found nowhere: the text was laid out
   * in a document that had none of them.
   */
  rename(css: string): string {
    const names = new Set(this.#names);
    for (const f of document.fonts) { const n = f.family.replace(/^["']|["']$/g, '').toLowerCase(); if (!n.startsWith('lpf')) names.add(n); }
    if (!names.size) return css;
    const any = [...names].sort((a, b) => b.length - a.length).map(n => n.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|');
    const quoted = new RegExp(`(["'])(${any})\\1`, 'gi'), bare = new RegExp(`(?<=[\\s,:])(${any})(?=\\s*(?:[,;}!]|$))`, 'gi');
    return css.replace(/(?<![\w-])font(?:-family)?\s*:[^;}]*/gi, d => d.replace(quoted, (_, _q, n: string) => `"${this.#prefix}${n.toLowerCase()}"`).replace(bare, (n: string) => `"${this.#prefix}${n.toLowerCase()}"`));
  }
  dispose(): void { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== this.#sheet); }
}

/** The styles that applied in the section's own document, as text for a shadow root of this one. */
function stylesOf(doc: Document): { css: string; faces: { family: string; css: string }[] } {
  const win = doc.defaultView!, faces: { family: string; css: string }[] = [], rem = parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 16;
  const walk = (rules: CSSRuleList): string => {
    let out = '';
    for (const rule of rules) {
      // (By number: the iframe has classes of its own.) Conditions are settled here, where the page was the iframe's.
      if (rule.type === 4) { if (win.matchMedia((rule as CSSMediaRule).media.mediaText).matches) out += walk((rule as CSSMediaRule).cssRules); }
      else if (rule.type === 3) { const r = rule as CSSImportRule; if (r.styleSheet && (!r.media.mediaText || win.matchMedia(r.media.mediaText).matches)) out += sheet(r.styleSheet); }
      else if (rule.type === 5) faces.push({ family: (rule as CSSFontFaceRule).style.getPropertyValue('font-family').replace(/^["']|["']$/g, ''), css: cleanCss(rule.cssText) });
      else if (rule.type === 6 || rule.type === 10) continue; // @page, @namespace
      // XHTML knows no <P>: a rule for it applied to nothing, as it would not in this document.
      else if (rule.type === 1 && /(^|[\s>+~,(])[A-Z]/.test((rule as CSSStyleRule).selectorText)) continue;
      else out += rule.cssText + '\n';
    }
    return out;
  };
  const sheet = (s: CSSStyleSheet): string => { try { return walk(s.cssRules); } catch { return ''; } };
  let css = '';
  for (const s of doc.styleSheets) if (!s.disabled && (!s.media.mediaText || win.matchMedia(s.media.mediaText).matches)) css += sheet(s);
  css = cleanCss(css)
    // The book is not to reach its host element, and <html> is no root in here; rem is of the root it had.
    .replace(/:host(-context)?(\([^()]*\))?|::slotted\([^()]*\)/gi, ':not(*)').replace(/:root(?![\w-])/gi, 'html:nth-child(n)')
    .replace(/(?<![\w.#-])(-?\d*\.?\d+)rem\b/gi, (_, n: string) => `${Number(n) * rem}px`);
  return { css, faces };
}

const pagedNode = (n: Node): number => (n.nodeType === Node.TEXT_NODE ? (n.nodeValue!.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
  : ['script', 'style'].includes((n as Element).localName) ? NodeFilter.FILTER_REJECT : REPLACED.has((n as Element).localName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP);
/** What can be seen in a body, in order: text and pictures. The same list in the iframe and in the copy. */
function leavesOf(body: Element): Node[] {
  const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, pagedNode), out: Node[] = [];
  while (walker.nextNode()) out.push(walker.currentNode);
  return out;
}

export class Section {
  /** The pages it takes. */
  readonly pages: number;
  /** The copy: a document nothing is loaded into or run in. */
  readonly doc: Document;
  readonly #leaves: Node[];
  /** Per leaf, the page it starts on; for those that go on over the page, where in the text each further page starts. */
  readonly #first: Int32Array;
  readonly #breaks = new Map<number, { offset: number; page: number }[]>();
  readonly #starts: Place[] = [];
  /** Per element of the body, in order, the first and the last page anything of it is on. */
  readonly #from: Int32Array; readonly #to: Int32Array;
  #sheet!: CSSStyleSheet;
  #background = '';
  readonly #step: number; readonly #way: 1 | -1; readonly #vertical: boolean;
  readonly #fixed: Setting['fixed'];

  /** Takes the section over as it is laid out now. */
  static async take(index: number, setting: Setting, page: Geometry, fonts: Fonts): Promise<Section> {
    const { css, faces } = stylesOf(setting.doc), section = new Section(index, setting, page);
    await fonts.add(faces);
    section.#sheet = new CSSStyleSheet(); section.#sheet.replaceSync(fonts.rename(css));
    for (const el of [section.doc.documentElement, ...section.doc.querySelectorAll<HTMLElement>('[style]')]) { const s = el.getAttribute('style'); if (s) el.setAttribute('style', fonts.rename(s)); }
    return section;
  }

  private constructor(readonly index: number, setting: Setting, readonly page: Geometry) {
    const { doc, step } = setting, win = doc.defaultView!, root = doc.documentElement, body = doc.body;
    const style = win.getComputedStyle(body), html = win.getComputedStyle(root);
    this.#vertical = /^vertical/.test(style.writingMode); this.#step = step; this.#fixed = setting.fixed;
    const rtl = body.dir === 'rtl' || style.direction === 'rtl' || root.dir === 'rtl'; this.#way = rtl && !this.#vertical ? -1 : 1;
    this.#background = cleanCss(style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none' ? html.background : style.background);
    if (/^rgba\(0, 0, 0, 0\)( none)?/.test(this.#background) && !/url|gradient/.test(this.#background)) this.#background = '';

    this.doc = document.implementation.createHTMLDocument('');
    this.doc.replaceChild(this.doc.importNode(root, true), this.doc.documentElement);
    this.doc.head.replaceChildren(); // its styles are in the sheet

    const elements = [...body.querySelectorAll<HTMLElement>('*')], copies = [...this.doc.body.querySelectorAll<HTMLElement>('*')];
    elements.forEach((el, i) => {
      // As the browser read it, not as it was written: nothing is left to escapes.
      if (el.hasAttribute('style')) copies[i].setAttribute('style', cleanCss(el.style.cssText));
      // A picture keeps the size it came to: pages that do not show it do without it.
      if (el.matches(PICTURES)) { const { width, height } = win.getComputedStyle(el); if (width.endsWith('px') && height.endsWith('px')) for (const [k, v] of [['width', width], ['height', height]]) copies[i].style.setProperty(k, v, 'important'); }
    });

    // Where things are: along the flow, in pages.
    const at = root.getBoundingClientRect(), last = Math.max(0, setting.pages - 1);
    const pageAt = (v: number): number => Math.max(0, Math.min(last, Math.floor(v / step)));
    const along = (r: DOMRect): [number, number] => (this.#fixed ? [0, 0] : this.#vertical ? [r.top - at.top, r.bottom - at.top] : rtl ? [at.right - r.right, at.right - r.left] : [r.left - at.left, r.right - at.left]);
    const spot = new Map<Element, number>(elements.map((el, i) => [el, i]));
    this.#from = new Int32Array(elements.length).fill(last + 1); this.#to = new Int32Array(elements.length).fill(-1);
    for (let i = elements.length - 1; i >= 0; i--) {
      const r = elements[i].getBoundingClientRect();
      if (r.width || r.height) { const [a, b] = along(r); this.#from[i] = Math.min(this.#from[i], pageAt(a + 0.5)); this.#to[i] = Math.max(this.#to[i], pageAt(b - 0.5)); }
      const up = elements[i].parentElement && spot.get(elements[i].parentElement!);
      if (up !== null && up !== undefined) { this.#from[up] = Math.min(this.#from[up], this.#from[i]); this.#to[up] = Math.max(this.#to[up], this.#to[i]); }
    }

    const leaves = leavesOf(body), range = doc.createRange();
    this.#leaves = leavesOf(this.doc.body); this.#first = new Int32Array(leaves.length);
    let seen = 0, any = false;
    leaves.forEach((leaf, i) => {
      let rects: DOMRect[];
      if (leaf.nodeType === Node.TEXT_NODE) { range.selectNodeContents(leaf); rects = [...range.getClientRects()].filter(r => r.width > 0); } else rects = [(leaf as Element).getBoundingClientRect()].filter(r => r.width || r.height);
      if (!rects.length) { this.#first[i] = Math.min(seen, last); return; } // not shown: where the text has got to
      any = true;
      let first = last, end = 0;
      for (const r of rects) { const p = pageAt(along(r)[0] + 0.5); first = Math.min(first, p); end = Math.max(end, p); }
      this.#first[i] = first; seen = Math.max(seen, first);
      this.#starts[first] ??= { node: this.#leaves[i], offset: 0 };
      if (leaf.nodeType !== Node.TEXT_NODE || end === first) return;
      const text = leaf as Text, pageOf = (o: number): number => {
        for (let k = o; k < text.length; k++) { range.setStart(text, k); range.setEnd(text, k + 1); for (const r of range.getClientRects()) if (r.width > 0) return pageAt(along(r)[0] + 0.5); }
        return end;
      };
      const breaks: { offset: number; page: number }[] = []; let low = 0;
      for (let p = first + 1; p <= end; p++) {
        let a = low, b = text.length; // the first character on page p or later
        while (a < b) { const mid = (a + b) >> 1; if (pageOf(mid) >= p) b = mid; else a = mid + 1; }
        low = a; breaks.push({ offset: a, page: p }); this.#starts[p] ??= { node: this.#leaves[i], offset: a };
      }
      this.#breaks.set(i, breaks); seen = Math.max(seen, end);
    });
    // A chapter of nothing at all takes no page (foliate would give it one, or none).
    this.pages = this.#fixed ? 1 : any ? Math.max(1, setting.pages) : 0;
    for (let p = this.pages - 1; p >= 0; p--) this.#starts[p] ??= this.#starts[p + 1] ?? { node: this.doc.body, offset: this.doc.body.childNodes.length };
  }

  /** What is on page n: from its first letter to the next page's. */
  range(n: number): Range {
    const range = this.doc.createRange(), put = (which: 'setStart' | 'setEnd', p: Place): void => { if (p.node.nodeType === Node.TEXT_NODE || p.node === this.doc.body) range[which](p.node, p.offset); else range[which](p.node.parentNode!, [...p.node.parentNode!.childNodes].indexOf(p.node as ChildNode)); };
    range.selectNodeContents(this.doc.body);
    const next = this.#starts[n + 1]; if (next) put('setEnd', next);
    const start = this.#starts[n]; if (start) put('setStart', start);
    return range;
  }

  /** The page a place is on: an element's is where the first thing to be seen in it (or after it) is. */
  pageOf(anchor: Node | Range | number | null | undefined): number {
    if (typeof anchor === 'number') return Math.max(0, Math.min(this.pages - 1, Math.floor(anchor * this.pages + 1e-6)));
    if (!anchor || !this.#leaves.length) return 0;
    let node: Node, offset = 0;
    if ('startContainer' in anchor) { node = anchor.startContainer; offset = anchor.startOffset; if (node.nodeType !== Node.TEXT_NODE && node.childNodes[offset]) { node = node.childNodes[offset]; offset = 0; } } else node = anchor;
    let a = 0, b = this.#leaves.length;
    while (a < b) {
      const mid = (a + b) >> 1, leaf = this.#leaves[mid], how = leaf === node ? 0 : node.compareDocumentPosition(leaf);
      if (leaf === node || how & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_CONTAINS)) b = mid; else a = mid + 1;
    }
    if (a === this.#leaves.length) return this.pages - 1;
    let page = this.#first[a];
    if (this.#leaves[a] === node) for (const br of this.#breaks.get(a) ?? []) if (br.offset <= offset) page = br.page;
    return Math.max(0, Math.min(this.pages - 1, page));
  }

  /** Page n: an element to put into a page of the book. What is on other pages is there, unseen: it holds this one in its place. */
  render(n: number): { host: HTMLElement; root: ShadowRoot } {
    const { width, height, top, bottom } = this.page, host = document.createElement('div');
    // Nothing is inherited from the site; but whether text can be selected is the book component's to say.
    host.style.cssText = `all:initial;-webkit-user-select:inherit;display:block;position:relative;width:100%;height:100%;overflow:hidden;contain:layout paint;${this.#background ? `background:${this.#background}` : ''}`;
    const root = host.attachShadow({ mode: 'open' }), view = document.createElement('div'), flow = document.createElement('div');
    root.adoptedStyleSheets = [this.#sheet];
    const html = document.importNode(this.doc.documentElement, true), body = [...html.children].find(e => e.localName === 'body') as HTMLElement;
    for (const el of [html, body]) el.style.setProperty('background', 'none', 'important'); // the whole page has it
    if (this.#fixed) {
      const { width: w, height: h } = this.#fixed, k = Math.min(width / w, height / h);
      view.style.cssText = `position:absolute;left:${(width - w * k) / 2}px;top:${(height - h * k) / 2}px;width:${w}px;height:${h}px;overflow:hidden;transform:scale(${k});transform-origin:0 0`;
      flow.style.cssText = 'position:absolute;inset:0';
    } else {
      // The root of a document shows what goes past it, column after column; here it is told to.
      html.style.setProperty('overflow', 'visible', 'important');
      const by = -n * this.#step * this.#way;
      view.style.cssText = `position:absolute;left:0;top:${top}px;width:${width}px;height:${height - top - bottom}px;overflow:hidden`;
      flow.style.cssText = `position:absolute;left:${this.#vertical ? 0 : by}px;top:${this.#vertical ? by : 0}px;width:${width}px;height:100%`;
      const all = body.querySelectorAll<HTMLElement>('*'), unseen = new Set<Element | null>();
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (this.#from[i] <= n && this.#to[i] >= n) continue;
        if (el.matches('img')) { el.removeAttribute('srcset'); el.setAttribute('src', EMPTY); } else if (el.matches('video, audio')) { el.removeAttribute('src'); el.removeAttribute('poster'); el.replaceChildren(); }
        if (unseen.has(el.parentElement)) { unseen.add(el); continue; }
        if (this.#to[i] < 0) continue; // nothing to see anyway
        unseen.add(el);
        // Not seen, not read aloud, not selected; and what comes well after this page cannot move it.
        if (this.#from[i] > n + 1) el.style.setProperty('display', 'none', 'important'); else el.style.setProperty('visibility', 'hidden', 'important');
      }
    }
    flow.append(html); view.append(flow); root.append(view);
    return { host, root };
  }
}
