// What lies under a point of the page: text, something with a behaviour of its own, or nothing. Asked once, when a
// finger comes down, so that the book can tell reading and tapping from turning.
import type { Over } from '../book';

/** Elements that do something when touched: a touch on them is theirs unless it turns into a drag. */
export const CONTROLS = 'a, button, input, select, textarea, label, summary, video, audio, iframe, [contenteditable], [tabindex]:not([tabindex="-1"])';
/** How far outside a line of text (CSS px) a point still counts as on it. */
const SLACK = 4;

type CaretDocument = Document & {
  caretPositionFromPoint?(x: number, y: number, options?: { shadowRoots?: ShadowRoot[] }): { offsetNode: Node; offset: number } | null;
  caretRangeFromPoint?(x: number, y: number): Range | null;
};

/**
 * What lies under (x, y), client CSS px. `root`: the tree the pages live in (a document, or the shadow root of a
 * component the book is in). `pages`: the page elements; only what is inside one of them counts (an ancestor of the
 * book with a tabindex is not a control on the page).
 */
export function underPoint(x: number, y: number, root: Document | ShadowRoot = document, pages?: readonly Element[]): Over {
  const el = root.elementFromPoint(x, y);
  if (!el) return 'blank';
  const page = pages ? pages.find(p => p.contains(el)) : undefined;
  if (pages && !page) return 'blank';
  const control = el.closest(CONTROLS);
  if (control && (!page || page.contains(control))) return 'control';
  if (el.shadowRoot) return underShadow(x, y, el.shadowRoot);
  const d = (root instanceof Document ? root : root.ownerDocument) as CaretDocument;
  let node: Node | null = null, offset = 0;
  // Inside a shadow root the caret has to be asked for with that root, or the answer stops at its host.
  const position = root instanceof Document ? d.caretPositionFromPoint?.(x, y) : d.caretPositionFromPoint?.(x, y, { shadowRoots: [root] });
  if (position) { node = position.offsetNode; offset = position.offset; }
  else { const range = d.caretRangeFromPoint?.(x, y); if (range) { node = range.startContainer; offset = range.startOffset; } }
  if (!node || node.nodeType !== Node.TEXT_NODE || (page && !page.contains(node))) return 'blank';
  // The caret lands next to the nearest character even far from the text: on text only inside that character's box.
  const text = node as Text, range = d.createRange();
  for (const i of [offset, offset - 1]) {
    if (i < 0 || i >= text.length) continue;
    range.setStart(text, i); range.setEnd(text, i + 1);
    for (const r of range.getClientRects()) if (x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK) return 'text';
  }
  return 'blank';
}

/** The same inside a page's own shadow root (a book's content kept apart from the site's styles), however deep. */
function underShadow(x: number, y: number, root: ShadowRoot): Over {
  const el = root.elementFromPoint(x, y);
  if (!el || el.getRootNode() !== root) return 'blank';
  if (el.closest(CONTROLS)) return 'control';
  if (el.shadowRoot) return underShadow(x, y, el.shadowRoot);
  // Not every browser gives the caret inside a shadow root: the lines of the element's own text say the same.
  const range = root.ownerDocument.createRange();
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim()) {
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) if (x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK) return 'text';
  }
  return 'blank';
}
