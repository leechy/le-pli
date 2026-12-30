// Whether a book on the site can be live, and making it so. Every book goes through here: the hero, the
// examples, the cards. A book that cannot be live stays "flat": its pages as plain HTML (styles/book.css).

/** le-pli draws with WebGL2 and throws without it. */
export function canDraw(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

let library: Promise<boolean> | undefined;

/**
 * Registers <le-pli> and <le-pli-page>, once per page however many books ask. False where the library cannot
 * run or did not arrive; it is loaded on its own so that either costs the page only the turning.
 */
export function loadLibrary(): Promise<boolean> {
  library ??= canDraw() ? import('le-pli-element/define').then(() => true, () => false) : Promise.resolve(false);
  return library;
}

/**
 * Makes the book inside a frame live. The frame is an element with the classes `book-frame flat` around one
 * <le-pli>. Resolves with the <le-pli> once it is live, or null when the frame has to stay flat.
 */
export async function makeLive(frame: HTMLElement): Promise<HTMLElement | null> {
  const book = frame.querySelector<HTMLElement>('le-pli');
  if (!book || !(await loadLibrary())) return null;
  frame.classList.remove('flat');
  return book;
}
