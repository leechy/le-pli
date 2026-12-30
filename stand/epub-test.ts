// <le-pli> and openBook for tests/foliate: the test hands over the bytes of a book. ?single, ?capture=fo, ?interaction=….
import 'le-pli-element/define';
import type { LePliElement } from 'le-pli-element';
import { openBook, type BookController, type OpenOptions } from 'le-pli-foliate';

const params = new URLSearchParams(location.search);
let el = document.getElementById('book') as LePliElement;
if (params.get('capture') === 'fo') { const other = document.createElement('le-pli'); other.id = 'book'; other.backend = 'foreign-object'; el.replaceWith(other); el = other; }
if (params.has('single')) { el.style.width = '400px'; el.display = 'single'; }
el.interaction = (params.get('interaction') ?? 'turn') as 'turn';
const log: string[] = [];
for (const type of ['turnstart', 'turnend', 'pagechange']) el.addEventListener(type, e => log.push(`${type} ${JSON.stringify((e as CustomEvent).detail)}`));

/** The text of page n of <le-pli> that can be seen: every character whose box lies within the page. */
function seen(n: number): string {
  const page = el.querySelectorAll<HTMLElement>('le-pli-page')[n], root = page.firstElementChild?.shadowRoot; if (!root) return '';
  const box = page.getBoundingClientRect(), walker = document.createTreeWalker(root.querySelector('body')!, NodeFilter.SHOW_TEXT), range = document.createRange();
  let out = '';
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    if (getComputedStyle(t.parentElement!).visibility === 'hidden') continue;
    for (let i = 0; i < t.length; i++) {
      range.setStart(t, i); range.setEnd(t, i + 1); const r = [...range.getClientRects()].find(q => q.width > 0);
      if (r && r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1) out += t.data[i];
    }
  }
  return out;
}
let open: BookController | null = null;
const api = {
  el, log, seen, get open() { return open; },
  async show(base64: string, options: OpenOptions = {}, name = 'book.epub') {
    const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name), from = performance.now();
    open = await openBook(el, file, options); const shown = performance.now() - from;
    await open.complete; return { shown, complete: performance.now() - from, pages: el.pageCount };
  },
};
declare global { interface Window { epubTest: typeof api } }
Object.assign(window, { epubTest: api });
document.title = 'ready';
