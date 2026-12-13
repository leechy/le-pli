// What lies under a point of the page: text, something with a behaviour of its own, or nothing. Asked once, when a
// finger comes down, so that the book can tell reading and tapping from turning.
import type { Over } from '../book';

/** Elements that do something when touched: a touch on them is theirs unless it turns into a drag. */
export const CONTROLS = 'a, button, input, select, textarea, label, summary, video, audio, iframe, [contenteditable], [tabindex]';
/** How far outside a line of text (CSS px) a point still counts as on it. */
const SLACK = 4;

type CaretDocument = Document & {
  caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null;
  caretRangeFromPoint?(x: number, y: number): Range | null;
};

/** What lies under (x, y), client CSS px. */
export function underPoint(x: number, y: number, doc: Document = document): Over {
  const el = doc.elementFromPoint(x, y);
  if (!el) return 'blank';
  if (el.closest(CONTROLS)) return 'control';
  const d = doc as CaretDocument;
  let node: Node | null = null, offset = 0;
  const position = d.caretPositionFromPoint?.(x, y);
  if (position) { node = position.offsetNode; offset = position.offset; }
  else { const range = d.caretRangeFromPoint?.(x, y); if (range) { node = range.startContainer; offset = range.startOffset; } }
  if (!node || node.nodeType !== Node.TEXT_NODE) return 'blank';
  // The caret lands next to the nearest character even far from the text: on text only inside that character's box.
  const text = node as Text, range = doc.createRange();
  for (const i of [offset, offset - 1]) {
    if (i < 0 || i >= text.length) continue;
    range.setStart(text, i); range.setEnd(text, i + 1);
    for (const r of range.getClientRects()) if (x >= r.left - SLACK && x <= r.right + SLACK && y >= r.top - SLACK && y <= r.bottom + SLACK) return 'text';
  }
  return 'blank';
}
