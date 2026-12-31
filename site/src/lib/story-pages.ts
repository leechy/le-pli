// Cutting the home page's story (data/story.ts) into pages of the book, and building those pages.
// The story is the site's own content, so pictures are allowed here; lib/paginate.ts, which serves books read
// from a visitor's file, takes text only.
import type { StoryBlock } from '../data/story';

export function storyElement(block: StoryBlock, doc: Document): HTMLElement {
  if (block.kind !== 'figure') {
    const el = doc.createElement(block.kind === 'heading' ? 'h3' : 'p');
    el.textContent = block.text;
    return el;
  }
  const figure = doc.createElement('figure');
  const img = doc.createElement('img');
  img.src = block.src;
  img.alt = block.alt;
  // Its place is known before it loads, so the measuring does not wait for pictures.
  img.style.setProperty('--ratio', String(block.ratio));
  figure.append(img);
  if (block.caption) {
    const caption = doc.createElement('figcaption');
    caption.textContent = block.caption;
    figure.append(caption);
  }
  return figure;
}

/**
 * Cuts the story into pages. `measure` is an element laid out exactly like one page (same class, same size,
 * off screen). A block goes on the next page when it no longer fits; a heading is never left at the foot of a
 * page without what it heads; a block taller than a page gets a page to itself.
 */
export function paginateStory(blocks: StoryBlock[], measure: HTMLElement): StoryBlock[][] {
  const doc = measure.ownerDocument;
  const pages: StoryBlock[][] = [];
  let current: StoryBlock[] = [];
  const fill = () => measure.replaceChildren(...current.map((b) => storyElement(b, doc)));
  const overflows = () => measure.scrollHeight > measure.clientHeight;

  for (const block of blocks) {
    current.push(block);
    fill();
    if (current.length > 1 && overflows()) {
      current.pop();
      // What moves on: this block, and a heading that would otherwise be stranded at the foot of the page.
      const carried = current.length > 1 && current[current.length - 1].kind === 'heading' ? [current.pop()!] : [];
      pages.push(current);
      current = [...carried, block];
    }
  }
  if (current.length) pages.push(current);
  measure.replaceChildren();
  return pages;
}

/** One page of the book, as a <le-pli-page>. */
export function renderStoryPage(blocks: StoryBlock[], doc: Document, className: string): HTMLElement {
  const page = doc.createElement('le-pli-page');
  page.className = className;
  page.append(...blocks.map((block) => storyElement(block, doc)));
  return page;
}
