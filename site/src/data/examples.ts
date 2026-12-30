// The examples. Each one is a folder, src/examples/<slug>/, holding the book's markup (book.html: its
// <le-pli-page> children) and its page styles (book.css). The site renders those two files as the live book
// and prints the same two files as the example's source, so what is shown is what runs.
//
// Page styles must select by a class on the page itself, unique to the example (`.story`, not `le-pli-page`):
// several examples can share a page (the home page's cards), and a captured page does not see its ancestors.
// The site's own heading and paragraph styles reach into a page, so an example states its heading font and its
// margins itself; that also keeps the shown source true wherever it is pasted.
// Page padding is in em, never %: a percentage is a share of the parent's width, which is the whole book for a
// page as it is laid out but the page itself in the picture le-pli takes of it, so the two would differ.
import type { Key } from '../i18n/en';

export interface Example {
  slug: string;
  /** Attributes of the <le-pli> itself, as written in the shown source. An empty value is a bare attribute. */
  attrs: Record<string, string>;
  titleKey: Key;
  leadKey: Key;
  /** Extra controls rendered under the book. */
  extra?: 'epub';
}

// Every example lets a finger that goes up or down over the book scroll the page (scroll-through): a book in a
// page that scrolls should.
export const examples: Example[] = [
  { slug: 'spread', attrs: { display: 'spread', paper: 'book', page: '1', 'scroll-through': '' }, titleKey: 'cap.spread.title', leadKey: 'ex.spread.lead' },
  { slug: 'single', attrs: { display: 'single', paper: 'book', 'scroll-through': '' }, titleKey: 'cap.single.title', leadKey: 'ex.single.lead' },
  {
    slug: 'covers',
    attrs: { display: 'spread', paper: 'book', 'cover-title': 'Covers', 'cover-author': 'a short book about boards', 'cover-color': '#2e4a5a', endpaper: 'endpaper', 'scroll-through': '' },
    titleKey: 'cap.covers.title',
    leadKey: 'ex.covers.lead',
  },
  { slug: 'backgrounds', attrs: { display: 'spread', paper: 'magazine', page: '1', 'scroll-through': '' }, titleKey: 'cap.backgrounds.title', leadKey: 'ex.backgrounds.lead' },
  { slug: 'album', attrs: { display: 'spread', paper: 'card', aspect: '4/3', 'scroll-through': '' }, titleKey: 'cap.album.title', leadKey: 'ex.album.lead' },
  { slug: 'parser', attrs: { display: 'spread', paper: 'book', 'scroll-through': '' }, titleKey: 'cap.parser.title', leadKey: 'ex.parser.lead', extra: 'epub' },
];

const raw = import.meta.glob<string>('../examples/*/*.{html,css,txt}', { query: '?raw', import: 'default', eager: true });
const file = (slug: string, name: string): string | undefined => raw[`../examples/${slug}/${name}`];

/** The example's two files, as text. */
export function exampleFiles(slug: string): { html: string; css: string } {
  return { html: (file(slug, 'book.html') ?? '').trim(), css: (file(slug, 'book.css') ?? '').trim() };
}

const attributes = (attrs: Record<string, string>): string =>
  Object.entries(attrs).map(([name, value]) => (value === '' ? ` ${name}` : ` ${name}="${value}"`)).join('');
const indent = (text: string): string => text.split('\n').map((line) => (line ? `  ${line}` : line)).join('\n');

/** The complete snippet a reader would copy: the import (or the example's script), the book, its styles. */
export function exampleSource(example: Example): string {
  const { html, css } = exampleFiles(example.slug);
  // An example whose point is its script has a script.txt; the markup and styles still come from its two files.
  return [
    file(example.slug, 'script.txt')?.trim() ?? `import 'le-pli-element/define';`,
    '',
    `<le-pli${attributes(example.attrs)}>`,
    indent(html),
    '</le-pli>',
    '',
    '<style>',
    indent(css),
    '</style>',
  ].join('\n');
}

export const exampleBySlug = (slug: string): Example | undefined => examples.find((e) => e.slug === slug);
