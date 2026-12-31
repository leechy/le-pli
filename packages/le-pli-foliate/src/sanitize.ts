// A chapter of a book is somebody else's web page, and its content ends up in the site's own document. Everything that
// could run is taken out here, before a browser has rendered any of it: the chapter is parsed into an inert document,
// cleaned, and written out as XHTML, which a browser reads back exactly as written (HTML it might mend into something else).

const XHTML = 'http://www.w3.org/1999/xhtml';
/** Behind the cleaning, for the iframe a chapter is laid out in: no scripts, and nothing fetched but the book's own files. */
const CSP = "default-src 'none'; img-src blob: data:; media-src blob: data:; font-src blob: data:; style-src blob: data: 'unsafe-inline'";
/** Elements that run, embed or load something else. Each leaves an empty one in its place: places in a book (CFI) are counted by elements. */
const DROPPED = new Set(['script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'fencedframe', 'base', 'template', 'noembed', 'noframes']);
const ANIMATIONS = new Set(['animate', 'set', 'animatetransform', 'animatemotion']);
/** Attributes that act, or would act on the site the book is shown in. */
const DROPPED_ATTRIBUTES = new Set(['srcdoc', 'is', 'ping', 'action', 'formaction', 'target', 'autoplay', 'autofocus', 'loading', 'contenteditable', 'manifest', 'nonce', 'slot', 'part', 'exportparts', 'popover', 'popovertarget', 'commandfor', 'command', 'accesskey']);
const URLS = new Set(['href', 'src', 'data', 'poster', 'background', 'cite', 'longdesc', 'lowsrc', 'dynsrc', 'classid', 'codebase', 'archive', 'profile', 'usemap']);
const NAME = /^[A-Za-z_][\w.-]*$/;

/** The scheme of a URL as a browser reads it (it skips spaces and control characters), or ''. */
const scheme = (url: string): string => /^([a-z][a-z\d+.-]*):/i.exec(url.replace(/[\u0000-\u0020\u007f-\u00a0]/g, ''))?.[1].toLowerCase() ?? '';
/** Files of the book itself (foliate-js hands them out as blobs). A path left as it was is in no book, and would be asked of the site. */
export const ownResource = (url: string): boolean => /^#|^blob:|^data:(image|font|audio|video|application\/(x-)?font|text\/css)/i.test(url.trim());
const followable = (url: string): boolean => ['', 'http', 'https', 'mailto', 'tel'].includes(scheme(url));

/** Style text: resources not of the book are not loaded. */
export function cleanCss(css: string): string {
  // Letters written as escapes (u\72l) are letters: read as such first, or they would pass.
  return css.replace(/\\([0-9a-f]{1,6})\s?/gi, (all, hex: string) => { const c = parseInt(hex, 16); return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ? String.fromCharCode(c) : all; }).replace(/\\([g-z])/gi, '$1')
    .replace(/@import\s*(["'])(?!blob:|data:)[^"']*\1[^;]*;?/gi, '')
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi, (all, a?: string, b?: string, c?: string) => (ownResource(a ?? b ?? c ?? '') ? all : 'url("data:,")'))
    .replace(/((?:-webkit-)?image-set|src)\(/gi, 'blocked(');
}

/**
 * Style text as columns understand it. foliate-js does some of this, to separate style sheets only: the same for styles
 * in the text itself, and with breaks written so that Firefox knows them too. vw and vh are of the page, not of the window.
 */
export function pageCss(css: string): string {
  return css.replace(/(?<=[{\s;]|^)-epub-/gi, '')
    .replace(/(?:page-)?break-(before|after)\s*:\s*(?:always|page|left|right|recto|verso)\b/gi, 'break-$1: column')
    .replace(/(?:page-)?break-(before|after|inside)\s*:\s*(?:avoid-page|avoid)\b(?!-)/gi, 'break-$1: avoid')
    // (In the conditions of a media query a variable would not do.)
    .split(/(@media[^{]*\{)/i).map((part, i) => (i % 2 ? part : part.replace(/(?<![\w.-])(\d*\.?\d+)v([wh])\b/gi, (_, n: string, d: string) => `calc(${n} * var(--lpf-v${d.toLowerCase()}))`))).join('');
}

/** Replaces an element by another of its place: same children or none, no attributes. */
function swap(el: Element, name: string, o: { children?: boolean; hidden?: boolean } = {}): Element {
  const other = el.ownerDocument.createElementNS(XHTML, name);
  if (o.children) other.append(...el.childNodes);
  if (o.hidden) other.setAttribute('hidden', '');
  el.replaceWith(other);
  return other;
}

function cleanElement(el: Element): void {
  const name = el.localName.toLowerCase(), html = el.namespaceURI === XHTML || !el.namespaceURI;
  if (name === 'object' && /^image\//.test(el.getAttribute('type') ?? '') && /^blob:/.test(el.getAttribute('data') ?? '')) {
    const img = swap(el, 'img'); img.setAttribute('src', el.getAttribute('data')!); img.setAttribute('alt', el.textContent?.trim() ?? '');
    for (const a of ['class', 'id', 'style', 'width', 'height']) if (el.hasAttribute(a)) img.setAttribute(a, el.getAttribute(a)!);
    cleanAttributes(img); return;
  }
  if (DROPPED.has(name) || (ANIMATIONS.has(name) && /^(xlink:)?href$|^on/i.test(el.getAttribute('attributeName')?.trim() ?? ''))) { swap(el, 'span', { hidden: true }); return; }
  if (name === 'meta' && el.hasAttribute('http-equiv')) { el.remove(); return; }
  if (name === 'link' && !(/\bstylesheet\b/i.test(el.getAttribute('rel') ?? '') && !/\balternate\b/i.test(el.getAttribute('rel') ?? '') && ownResource(el.getAttribute('href') ?? ''))) { swap(el, 'span', { hidden: true }); return; }
  // An element of the site's own (a custom one) must not come to life in a book; nor can XML write a name like <o:p>.
  // A form would send itself to the site, reloading it.
  if (!NAME.test(el.localName) || (html && (name.includes('-') || name === 'form'))) {
    const attributes = [...el.attributes], other = swap(el, name === 'form' ? 'div' : 'span', { children: true });
    for (const a of attributes) if (['class', 'id', 'style', 'lang', 'dir', 'title', 'hidden'].includes(a.name)) other.setAttribute(a.name, a.value);
    el = other;
  }
  if (name === 'style') el.textContent = cleanCss(pageCss(el.textContent ?? ''));
  cleanAttributes(el);
}

function cleanAttributes(el: Element): void {
  const link = ['a', 'area'].includes(el.localName.toLowerCase());
  for (const a of [...el.attributes]) {
    const name = a.localName.toLowerCase();
    const gone = !NAME.test(a.localName) || name.startsWith('on') || DROPPED_ATTRIBUTES.has(name) || name === 'xmlns' && a.name === 'xmlns'
      || (URLS.has(name) && !(link && name === 'href' ? followable(a.value) : ownResource(a.value)))
      || (el.namespaceURI !== XHTML && name !== 'style' && a.value.includes('\\')) // (a url() written with escapes)
      || (name === 'srcset' && a.value.split(/,\s+|\s+/).some(part => /[/:]/.test(part) && !ownResource(part)));
    if (gone) el.removeAttributeNode(a);
    else if (name === 'style') a.value = cleanCss(pageCss(a.value));
    // SVG's presentation attributes take url() as well.
    else if (/url\(/i.test(a.value)) a.value = cleanCss(a.value);
  }
}

const broken = (doc: Document): boolean => !doc.documentElement || doc.querySelector('parsererror') !== null;

/** A chapter with everything that runs taken out, as XHTML text. `type`: what the book says it is. `lang`: the book's language. */
export function sanitize(text: string, type: string, lang = ''): string {
  const parser = new DOMParser();
  let doc = parser.parseFromString(text, /svg/.test(type) ? 'image/svg+xml' : /xml/.test(type) ? 'application/xhtml+xml' : 'text/html');
  if (broken(doc) || !['html', 'svg'].includes(doc.documentElement.localName)) doc = parser.parseFromString(text, 'text/html');
  // A chapter that is a drawing, or that names its style sheet the XML way: made an ordinary page.
  if (doc.documentElement.localName === 'svg') {
    const page = document.implementation.createHTMLDocument(''), svg = page.importNode(doc.documentElement, true), box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/);
    if (box?.length === 4) { const m = page.createElement('meta'); m.name = 'viewport'; m.content = `width=${box[2]}, height=${box[3]}`; page.head.append(m); }
    page.body.append(svg); page.body.setAttribute('style', 'margin:0'); doc = page;
  }
  const root = doc.documentElement;
  let head = [...root.children].find(e => e.localName === 'head'), body = [...root.children].find(e => e.localName === 'body');
  if (!body) { body = doc.createElementNS(XHTML, 'body'); if (head) head.after(body); else root.append(body); }
  if (!head) { head = doc.createElementNS(XHTML, 'head'); root.prepend(head); }
  for (const n of doc.childNodes) if (n.nodeType === Node.PROCESSING_INSTRUCTION_NODE && (n as ProcessingInstruction).target === 'xml-stylesheet') {
    const href = /href\s*=\s*["']([^"']+)/.exec((n as ProcessingInstruction).data)?.[1];
    if (href) { const l = doc.createElementNS(XHTML, 'link'); l.setAttribute('rel', 'stylesheet'); l.setAttribute('href', href); head.append(l); }
  }
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_COMMENT | NodeFilter.SHOW_CDATA_SECTION | NodeFilter.SHOW_PROCESSING_INSTRUCTION), odd: Node[] = [];
  while (walker.nextNode()) odd.push(walker.currentNode);
  for (const n of odd) if (n.nodeType === Node.CDATA_SECTION_NODE) (n as CDATASection).replaceWith(n.nodeValue ?? ''); else (n as ChildNode).remove();
  cleanAttributes(root);
  for (const el of [...root.querySelectorAll('*')]) if (root.contains(el)) cleanElement(el);
  const csp = doc.createElementNS(XHTML, 'meta'); csp.setAttribute('http-equiv', 'Content-Security-Policy'); csp.setAttribute('content', CSP);
  head.prepend(csp);
  if (lang && !root.hasAttribute('lang')) root.setAttribute('lang', root.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang') || lang);
  // What XML cannot hold at all.
  return new XMLSerializer().serializeToString(root).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
}
