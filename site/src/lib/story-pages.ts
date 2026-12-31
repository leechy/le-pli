// Cutting the home page's story (data/story.ts) into pages of the book, and building those pages.
// The story is the site's own content, so pictures are allowed here; lib/paginate.ts, which serves books read
// from a visitor's file, takes text only.
import type { StoryBlock } from '../data/story';

/** The room a page has for its content, px: what a picture is sized against. */
export interface Room {
  width: number;
  height: number;
}

export function storyElement(block: StoryBlock, doc: Document, room: Room): HTMLElement {
  if (block.kind !== 'figure') {
    const el = doc.createElement(block.kind === 'heading' ? 'h3' : 'p');
    el.textContent = block.text;
    return el;
  }
  const figure = doc.createElement('figure');
  const img = doc.createElement('img');
  img.src = block.src;
  img.alt = block.alt;
  // Its size is worked out here, in px, from its own proportions and its share of the page: known before it
  // loads, so the measuring does not wait for pictures, and the same in the page and in the picture le-pli
  // takes of it.
  const height = Math.min(room.height * block.share, room.width / block.ratio);
  img.style.height = `${Math.floor(height)}px`;
  img.style.width = `${Math.floor(height * block.ratio)}px`;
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
export function paginateStory(blocks: StoryBlock[], measure: HTMLElement, room: Room): StoryBlock[][] {
  const doc = measure.ownerDocument;
  const pages: StoryBlock[][] = [];
  let current: StoryBlock[] = [];
  const fill = () => measure.replaceChildren(...current.map((b) => storyElement(b, doc, room)));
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
export function renderStoryPage(blocks: StoryBlock[], doc: Document, className: string, room: Room): HTMLElement {
  const page = doc.createElement('le-pli-page');
  page.className = className;
  page.append(...blocks.map((block) => storyElement(block, doc, room)));
  return page;
}
