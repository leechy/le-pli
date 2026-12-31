// The book before the library has loaded, and after: for tests/element/boot.spec.ts. The address says what book:
// ?w=801&h=500 (the box; no h: the book's own height), ?pages=8, ?page=3, ?single, ?side, ?room=20px 10px, ?covers (the
// author's own), ?pasted (with their endpapers), ?made (a cover from attributes), ?inset=12px, ?aspect=2/3, ?flex, ?block.
// window.bootTest.go() loads the library.
import { BOOT_CSS, bootScript } from '../packages/le-pli-element/src/boot';

const q = new URLSearchParams(location.search), n = Number(q.get('pages') ?? 8);
const attrs: Record<string, string | null> = {
  display: q.has('single') ? 'single' : null, page: q.get('page'), 'closed-position': q.has('side') ? 'side' : null, room: q.get('room'),
  'cover-inset': q.get('inset'), aspect: q.get('aspect'), 'cover-title': q.has('made') ? 'A title' : null, 'cover-color': q.has('made') ? '#336655' : null, gutter: q.get('gutter'),
};
const page = (i: number): string => {
  const cover = q.has('covers') && (i === 0 || i === n - 1), pasted = q.has('pasted') && (i === 1 || i === n - 2);
  return `<le-pli-page${cover ? ' cover' : ''}${pasted ? ' pasted' : ''}><p><b>Page ${i}.</b> A leaf is a modest machine. It has one hinge, which it shares with all the others, and three free sides.</p><p>Everything it will ever do follows from this.</p></le-pli-page>`;
};
const style = document.createElement('style');
style.textContent = BOOT_CSS + `le-pli{width:${q.get('w') ?? 800}px${q.has('h') ? `;height:${q.get('h')}px` : ''}}${q.has('flex') ? 'le-pli-page{display:flex;flex-direction:column;justify-content:center}' : ''}${q.has('block') ? 'le-pli-page{display:block}' : ''}`;
document.head.append(style);
// As a server would have sent it: the book, then the script.
document.getElementById('wrap')!.innerHTML = `<le-pli ${Object.entries(attrs).filter(([, v]) => v !== null).map(([k, v]) => `${k}="${v}"`).join(' ')}>${Array.from({ length: n }, (_, i) => page(i)).join('')}</le-pli>`;
new Function(bootScript())();
await document.fonts.ready;

const el = document.querySelector('le-pli') as HTMLElement & { turning: boolean };
/** Where the book and everything seen of it lies: its own box, each page shown, and what comes after the book. */
const boxes = (): Record<string, number[]> => {
  const box = (e: Element): number[] => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, out: Record<string, number[]> = { book: box(el), after: box(document.getElementById('after')!) };
  [...el.querySelectorAll('le-pli-page:not([class^=le-pli-])')].forEach((p, i) => { const r = p.getBoundingClientRect(), shown = r.width > 0 && getComputedStyle(p).visibility !== 'hidden' && (p as HTMLElement).checkVisibility?.({ opacityProperty: true }) !== false; if (shown) out[`page ${i}`] = box(p); });
  return out;
};
async function go(): Promise<void> {
  if (q.get('capture') === 'fo') (el as unknown as { backend: string }).backend = 'foreign-object';
  await import('le-pli-element/define'); await customElements.whenDefined('le-pli');
  await new Promise(r => setTimeout(r, 400)); // first textures, and the open pages shown by the browser itself
}
Object.assign(window, { bootTest: { el, boxes, go } });
document.title = 'ready';
