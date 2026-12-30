// Cutting a book's text into pages, and building those pages. Elements are made here from plain strings with
// textContent: nothing that came out of a file is ever parsed as HTML.
import type { Block } from './epub';

function element(block: Block, doc: Document): HTMLElement {
  const el = doc.createElement(block.kind === 'heading' ? 'h2' : 'p');
  el.textContent = block.text;
  return el;
}

/**
 * Cuts blocks into pages at paragraph boundaries. `measure` is an element laid out exactly like one page (same
 * class, same size, off screen). A block that is taller than a page gets a page to itself and is clipped there.
 */
export function paginate(blocks: Block[], measure: HTMLElement): Block[][] {
  const doc = measure.ownerDocument;
  const pages: Block[][] = [];
  let current: Block[] = [];
  measure.replaceChildren();
  for (const block of blocks) {
    measure.append(element(block, doc));
    if (current.length && measure.scrollHeight > measure.clientHeight) {
      pages.push(current);
      current = [];
      measure.replaceChildren(element(block, doc));
    }
    current.push(block);
  }
  if (current.length) pages.push(current);
  measure.replaceChildren();
  return pages;
}

/** One page of the book, as a <le-pli-page>. */
export function renderPage(blocks: Block[], doc: Document, className: string): HTMLElement {
  const page = doc.createElement('le-pli-page');
  page.className = className;
  page.append(...blocks.map((block) => element(block, doc)));
  return page;
}
