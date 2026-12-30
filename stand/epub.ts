// The EPUB stand: a small book of our own (stand/epub/make.mjs), or any the visitor picks or drops here, set by foliate-js.
// ?display=single, ?interaction=turn|read|select, ?size=120, ?capture=fo (the foreignObject capture), ?at=<a link of the contents, or a CFI>.
import 'le-pli-element/define';
import type { LePliElement } from 'le-pli-element';
import { openBook, type BookController, type Location, type TocItem } from 'le-pli-foliate';
import sampleUrl from './epub/sample.epub?url';

const params = new URLSearchParams(location.search), el = document.querySelector('le-pli') as LePliElement;
const ui = <T extends HTMLElement>(name: string): T => document.querySelector<T>(`[data-ui=${name}]`)!;
const status = document.getElementById('status')!, toc = document.getElementById('toc')!;
if (params.get('capture') === 'fo') { // (read when the element is first connected)
  const parent = el.parentElement!, other = document.createElement('le-pli'); other.setAttribute('interaction', 'select'); other.backend = 'foreign-object'; parent.replaceChild(other, el);
}
const book = document.querySelector('le-pli') as LePliElement;
if (params.get('display') === 'single') ui<HTMLSelectElement>('display').value = book.display = 'single';
const mode = params.get('interaction'); if (mode === 'turn' || mode === 'read' || mode === 'select') ui<HTMLSelectElement>('interaction').value = book.interaction = mode;

let size = Number(params.get('size')) || 100, open: BookController | null = null, turn = 0;
const styles = (): string => `html { font-size: ${size}% !important }`;
const buttons = new Map<TocItem, HTMLButtonElement>();
function list(items: readonly TocItem[]): HTMLElement {
  const ol = document.createElement('ol');
  for (const item of items) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = item.label || '…'; b.onclick = () => { void open?.goTo(item.href); }; buttons.set(item, b);
    li.append(b); if (item.subitems?.length) li.append(list(item.subitems)); ol.append(li);
  }
  return ol;
}
function where(l: Location): void {
  status.textContent = `page ${l.page + 1} of ${l.pageCount}${l.complete ? '' : '…'} · ${Math.round(l.fraction * 100)} %`;
  for (const [item, b] of buttons) b.classList.toggle('here', item === l.tocItem);
}
async function show(source: File | string): Promise<void> {
  const mine = ++turn;
  open?.dispose(); open = null; toc.replaceChildren(); buttons.clear(); status.textContent = 'opening…';
  try {
    const from = performance.now();
    const next = await openBook(book, source, { styles: styles(), onrelocate: where, start: source === sampleUrl ? params.get('at') ?? undefined : undefined });
    if (mine !== turn) { next.dispose(); return; }
    open = next; toc.append(list(open.toc)); if (open.location) where(open.location);
    const shown = performance.now() - from; await open.complete;
    Object.assign(window, { epubStand: { book, open, shown, laidOut: performance.now() - from } });
    document.title = 'ready';
  } catch (e) { console.error(e); if (mine === turn) status.textContent = `cannot open this book: ${(e as Error).message}`; }
}
function resize(by: number): void {
  size = Math.max(50, Math.min(300, size + by)); ui('size').textContent = `${size}%`; void open?.setStyles(styles());
}
ui('size').textContent = `${size}%`;
ui('smaller').onclick = () => resize(-10); ui('larger').onclick = () => resize(10);
ui<HTMLSelectElement>('display').onchange = e => { book.display = (e.target as HTMLSelectElement).value as 'single' | 'spread'; };
ui<HTMLSelectElement>('interaction').onchange = e => { book.interaction = (e.target as HTMLSelectElement).value as 'turn' | 'read' | 'select'; };
ui<HTMLInputElement>('file').onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void show(f); };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', () => document.body.classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); const f = e.dataTransfer?.files[0]; if (f) void show(f); });
addEventListener('keydown', e => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') book.next(); if (e.key === 'ArrowLeft' || e.key === 'PageUp') book.prev(); });
void show(sampleUrl);
