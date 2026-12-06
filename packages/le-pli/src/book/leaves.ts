// Which pages lie where: pages are sides of leaves, leaves turn, spreads are what lies open.
// Page indices are 0-based, in document order. Nothing here knows about the DOM.

export type Display = 'single' | 'spread';

const at = (page: number, pages: number): number | null => (page >= 0 && page < pages ? page : null);

/** How many leaves the pages make. */
export function leafCount(pages: number, display: Display): number {
  return display === 'spread' ? Math.ceil(pages / 2) : pages;
}

/** The pages printed on a leaf. In a spread, as in a printed book, leaf k carries 2k on its front and 2k+1 on its back. */
export function leafSides(leaf: number, pages: number, display: Display): { front: number; back: number | null } {
  return display === 'spread' ? { front: 2 * leaf, back: at(2 * leaf + 1, pages) } : { front: leaf, back: null };
}

/** The spread (in single display: the page) that shows a page. Page 0 lies alone on the right of spread 0. */
export function spreadOf(page: number, display: Display): number {
  return display === 'spread' ? Math.ceil(page / 2) : page;
}

/** The pages lying open in a spread; null where there is none. */
export function shown(spread: number, pages: number, display: Display): { left: number | null; right: number | null } {
  return display === 'spread' ? { left: at(2 * spread - 1, pages), right: at(2 * spread, pages) } : { left: null, right: at(spread, pages) };
}

/** The page a book is at after turning to a spread: the left page, or the right one when it lies alone. */
export function firstShown(spread: number, pages: number, display: Display): number {
  const s = shown(spread, pages, display);
  return s.left ?? s.right ?? Math.max(0, Math.min(pages - 1, display === 'spread' ? 2 * spread - 1 : spread));
}

/**
 * The paper a leaf turns with: hard if either side says so (a back cover is the back of the last leaf), otherwise
 * its front's, else its back's, else the book's default. `papers[i]` is page i's own paper, undefined for none.
 */
export function leafPaper(leaf: number, papers: readonly (string | undefined)[], fallback: string, display: Display): string {
  const { front, back } = leafSides(leaf, papers.length, display);
  const a = papers[front], b = back === null ? undefined : papers[back];
  if (a === 'hard' || b === 'hard') return 'hard';
  return a ?? b ?? fallback;
}
