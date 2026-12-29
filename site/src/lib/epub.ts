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
  /** The book was longer than this reader takes; these are its first chapters and blocks. */
  truncated: boolean;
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
// What one file can make the page do is bounded four ways. The first two refuse the file ('too-large'); the
// other two keep what was read so far and mark the book as truncated.
/** Text unpacked from the file, in characters, over all its documents: a small zip can hold a huge one. */
const MAX_CHARS = 8_000_000;
/** Documents read from the spine. */
const MAX_SPINE = 500;
/** Headings and paragraphs kept. */
const MAX_BLOCKS = 4000;
/** One block's text; a longer one is shortened and ends with an ellipsis. */
const MAX_BLOCK_CHARS = 20_000;

const clean = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();

/**
 * Unpacks one entry as text, giving up as soon as it has produced more than `limit` characters: the entry is
 * inflated piece by piece, so a bomb is dropped long before it is whole.
 */
function unpack(entry: JSZip.JSZipObject, limit: number): Promise<string> {
  return new Promise((done, fail) => {
    const parts: string[] = [];
    let length = 0;
    const stream = entry.internalStream('string');
    stream
      .on('data', (part: string) => {
        length += part.length;
        if (length > limit) {
          stream.pause();
          fail(new EpubError('too-large'));
        } else parts.push(part);
      })
      .on('error', () => fail(new EpubError('not-zip')))
      .on('end', () => done(parts.join('')))
      .resume();
  });
}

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

  // Everything unpacked draws on one budget.
  let budget = MAX_CHARS;
  const text = async (path: string): Promise<string | undefined> => {
    const entry = zip.file(path);
    if (!entry) return undefined;
    const content = await unpack(entry, budget);
    budget -= content.length;
    return content;
  };

  const containerText = await text('META-INF/container.xml');
  const container = containerText ? parse(containerText, 'application/xml') : null;
  const packagePath = container ? byLocalName(container, 'rootfile')[0]?.getAttribute('full-path') : null;
  if (!packagePath) throw new EpubError('no-container');

  const packageText = await text(packagePath);
  const pkg = packageText ? parse(packageText, 'application/xml') : null;
  if (!pkg) throw new EpubError('no-package');

  const hrefs = new Map<string, string>();
  for (const item of byLocalName(pkg, 'item')) {
    const id = item.getAttribute('id'), href = item.getAttribute('href');
    if (id && href) hrefs.set(id, href);
  }

  const chapters: Chapter[] = [];
  const spine = byLocalName(pkg, 'itemref');
  let truncated = spine.length > MAX_SPINE;
  let total = 0;
  for (const ref of spine.slice(0, MAX_SPINE)) {
    const href = hrefs.get(ref.getAttribute('idref') ?? '');
    const source = href ? await text(resolve(packagePath, href)) : undefined;
    if (!source) continue;
    const doc = parse(source, 'application/xhtml+xml') ?? parse(source, 'text/html');
    if (!doc) continue;
    // Their text is not the book's text.
    for (const el of [...doc.getElementsByTagName('*')]) if (el.localName === 'script' || el.localName === 'style') el.remove();

    const blocks: Block[] = [];
    for (const el of doc.getElementsByTagName('*')) {
      const heading = /^h[1-3]$/.test(el.localName);
      if (!heading && el.localName !== 'p') continue;
      let content = clean(el.textContent);
      if (!content) continue;
      if (content.length > MAX_BLOCK_CHARS) content = `${content.slice(0, MAX_BLOCK_CHARS)}…`;
      blocks.push({ kind: heading ? 'heading' : 'paragraph', text: content });
      if (++total >= MAX_BLOCKS) break;
    }
    if (blocks.length) {
      chapters.push({ title: blocks.find((b) => b.kind === 'heading')?.text ?? `Chapter ${chapters.length + 1}`, blocks });
    }
    if (total >= MAX_BLOCKS) {
      truncated = true;
      break;
    }
  }
  if (!chapters.length) throw new EpubError('empty');

  return { title: clean(byLocalName(pkg, 'title')[0]?.textContent) || 'Untitled', chapters, truncated };
}
