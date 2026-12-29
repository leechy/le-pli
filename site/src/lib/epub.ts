// A small EPUB reader for the "bring your own parser" example. It takes TEXT ONLY: headings and paragraphs, as
// plain strings. Nothing from the file (markup, attributes, styles, images, scripts, addresses) is ever handed
// to the page as HTML; the page builds its own elements from these strings (see paginate.ts).
import JSZip from 'jszip';

export interface Block {
  kind: 'heading' | 'paragraph';
  text: string;
}
export interface Chapter {
  title: string;
  blocks: Block[];
}
export interface Epub {
  title: string;
  chapters: Chapter[];
}

export type EpubProblem = 'not-zip' | 'no-container' | 'no-package' | 'empty' | 'too-large';

export class EpubError extends Error {
  constructor(readonly reason: EpubProblem) {
    super(reason);
    this.name = 'EpubError';
  }
}

/** Larger files are refused before they are opened. */
export const MAX_BYTES = 20 * 1024 * 1024;
/** A book is cut off after this many blocks: enough for a demo, and a bound on what one file can make us build. */
const MAX_BLOCKS = 4000;

const clean = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();

/** Parses without running anything: a DOMParser document is inert (no scripts, no loads). */
function parse(text: string, type: DOMParserSupportedType): Document | null {
  const doc = new DOMParser().parseFromString(text, type);
  return doc.querySelector('parsererror') ? null : doc;
}

const byLocalName = (root: Document | Element, name: string): Element[] =>
  [...root.getElementsByTagName('*')].filter((el) => el.localName === name);

/** 'OEBPS/book.opf' + 'text/c1.xhtml' → 'OEBPS/text/c1.xhtml'. */
function resolve(base: string, href: string): string {
  const parts = base.split('/').slice(0, -1);
  for (const part of decodeURIComponent(href.split('#')[0]).split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export async function readEpub(data: ArrayBuffer): Promise<Epub> {
  if (data.byteLength > MAX_BYTES) throw new EpubError('too-large');

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new EpubError('not-zip');
  }

  const containerText = await zip.file('META-INF/container.xml')?.async('string');
  const container = containerText ? parse(containerText, 'application/xml') : null;
  const packagePath = container ? byLocalName(container, 'rootfile')[0]?.getAttribute('full-path') : null;
  if (!packagePath) throw new EpubError('no-container');

  const packageText = await zip.file(packagePath)?.async('string');
  const pkg = packageText ? parse(packageText, 'application/xml') : null;
  if (!pkg) throw new EpubError('no-package');

  const hrefs = new Map<string, string>();
  for (const item of byLocalName(pkg, 'item')) {
    const id = item.getAttribute('id'), href = item.getAttribute('href');
    if (id && href) hrefs.set(id, href);
  }

  const chapters: Chapter[] = [];
  let total = 0;
  for (const ref of byLocalName(pkg, 'itemref')) {
    const href = hrefs.get(ref.getAttribute('idref') ?? '');
    const text = href ? await zip.file(resolve(packagePath, href))?.async('string') : undefined;
    if (!text) continue;
    const doc = parse(text, 'application/xhtml+xml') ?? parse(text, 'text/html');
    if (!doc) continue;
    // Their text is not the book's text.
    for (const el of [...doc.getElementsByTagName('*')]) if (el.localName === 'script' || el.localName === 'style') el.remove();

    const blocks: Block[] = [];
    for (const el of doc.getElementsByTagName('*')) {
      const heading = /^h[1-3]$/.test(el.localName);
      if (!heading && el.localName !== 'p') continue;
      const content = clean(el.textContent);
      if (!content) continue;
      blocks.push({ kind: heading ? 'heading' : 'paragraph', text: content });
      if (++total >= MAX_BLOCKS) break;
    }
    if (blocks.length) {
      chapters.push({ title: blocks.find((b) => b.kind === 'heading')?.text ?? `Chapter ${chapters.length + 1}`, blocks });
    }
    if (total >= MAX_BLOCKS) break;
  }
  if (!chapters.length) throw new EpubError('empty');

  return { title: clean(byLocalName(pkg, 'title')[0]?.textContent) || 'Untitled', chapters };
}
