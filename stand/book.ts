// The book stand: a hard-bound book of generated pages in a <le-pli>. All the turning is the component's; this page
// only builds the pages, scales their type to the page width and offers a few controls.
// ?thickness=0.5&fall=60… : model parameters over the paper's own (the component's unstable `values` property).
import 'le-pli-element/define';
import { LOOK, PAPERS } from 'le-pli';
import type { LePliElement } from 'le-pli-element';
import { makeBook, scaleType } from './book-pages';
import { assetsReady } from './fixture';

const TEXT_PAGES = 12;
const params = new URLSearchParams(location.search);
const bar = document.getElementById('bar')!;
const el = document.querySelector('le-pli') as LePliElement;

const book = makeBook(el, TEXT_PAGES), pages = book.map(p => p.el);
// Light, shadow and focus (renderer), by their own names in the address: lightX, lightY, distance, size, blur, darkness,
// far, fade, shadowLift, focus.
const LOOKS = [
  ['lightX', 'lamp ←→', -0.5, 0.5, 0.01, LOOK.light[0]], ['lightY', 'lamp ↑↓', -0.5, 0.5, 0.01, LOOK.light[1]],
  ['distance', 'lamp height', 300, 4000, 50, LOOK.distance], ['size', 'lamp size', 0, 300, 5, LOOK.size],
  ['blur', 'blur at the page', 0, 30, 0.5, LOOK.blur], ['darkness', 'shadow at the page', 0, 0.8, 0.01, LOOK.darkness],
  ['far', 'shadow far up', 0, 0.8, 0.01, LOOK.far], ['fade', 'fades over', 20, 1000, 10, LOOK.fade],
  ['shadowLift', 'edge lift', 0, 10, 0.5, LOOK.lift], ['focus', 'defocus', 0, 6, 0.1, LOOK.focus],
] as const;
const look: Record<string, number> = Object.fromEntries(LOOKS.map(([key, , , , , v]) => { const s = params.get(key); return [key, s !== null && Number.isFinite(Number(s)) ? Number(s) : v]; }));
const applyLook = (): void => {
  el.look = { light: [look.lightX, look.lightY], distance: look.distance, size: look.size, blur: look.blur, darkness: look.darkness, far: look.far, fade: look.fade, lift: look.shadowLift, focus: look.focus };
};
applyLook();
const values: Record<string, number> = {};
for (const [key, value] of params) if (!['paper', 'perspective', 'display', 'interaction', 'tap', ...LOOKS.map(l => l[0])].includes(key) && value !== '' && Number.isFinite(Number(value))) values[key] = Number(value);
el.values = values;
el.paper = params.get('paper') ?? 'book';
el.perspective = Number(params.get('perspective') ?? 0.4);
if (params.get('display') === 'single') el.display = 'single';
const mode = params.get('interaction');
if (mode === 'turn' || mode === 'read' || mode === 'select') el.interaction = mode;
el.tapToTurn = params.has('tap');

// The type follows the page's width, which the component sets: watch one page and scale them all.
// The border box: the padding is in em, so the content box would move with the very type it sets.
new ResizeObserver(([entry]) => { const w = entry.borderBoxSize[0].inlineSize; if (w > 0) for (const p of pages) scaleType(p, w); }).observe(pages[0]);

bar.innerHTML = `
  <a href="./">← stand</a>
  <label>paper <select data-ui=paper>${Object.keys(PAPERS).map(p => `<option${p === el.paper ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
  <label>view <select data-ui=display><option value=spread>spread</option><option value=single${el.display === 'single' ? ' selected' : ''}>single page</option></select></label>
  <label>mode <select data-ui=interaction>${['turn', 'read', 'select'].map(m => `<option${m === el.interaction ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
  <label><input type=checkbox data-ui=tap${el.tapToTurn ? ' checked' : ''}> tap turns</label>
  <label>perspective <input type=range data-ui=perspective min=0 max=1 step=0.05 value=${el.perspective}></label>
  <span data-ui=status></span>
  <span class=looks>${LOOKS.map(([key, label, min, max, step]) => `<label>${label} <output data-out=${key}>${look[key]}</output><input type=range data-look=${key} min=${min} max=${max} step=${step} value=${look[key]}></label>`).join('')}</span>`;
for (const input of bar.querySelectorAll<HTMLInputElement>('[data-look]')) input.oninput = () => {
  const key = input.dataset.look!; look[key] = Number(input.value);
  bar.querySelector(`[data-out=${key}]`)!.textContent = input.value; applyLook();
};
const ui = <T extends HTMLElement>(name: string): T => bar.querySelector<T>(`[data-ui=${name}]`)!;
ui<HTMLSelectElement>('paper').onchange = e => { el.paper = (e.target as HTMLSelectElement).value; };
ui<HTMLSelectElement>('display').onchange = e => { el.display = (e.target as HTMLSelectElement).value as 'single' | 'spread'; status(); };
ui<HTMLSelectElement>('interaction').onchange = e => { el.interaction = (e.target as HTMLSelectElement).value as 'turn' | 'read' | 'select'; };
ui<HTMLInputElement>('tap').onchange = e => { el.tapToTurn = (e.target as HTMLInputElement).checked; };
ui<HTMLInputElement>('perspective').oninput = e => { el.perspective = Number((e.target as HTMLInputElement).value); };

/** Text page numbers lying open, or the cover. */
function status(): void {
  const open = el.display === 'spread' ? [el.page % 2 ? el.page : el.page - 1, el.page % 2 ? el.page + 1 : el.page] : [el.page];
  const numbers = open.filter(i => i >= 0 && i < pages.length).map(i => book[i].number).filter(n => n > 0);
  ui('status').textContent = el.page === 0 ? 'cover' : el.page >= pages.length - 1 && !numbers.length ? 'back cover'
    : numbers.length ? `${numbers.length > 1 ? 'pp.' : 'p.'} ${numbers.join('–')} of ${TEXT_PAGES}` : 'endpaper';
}
el.addEventListener('pagechange', status);
status();

await assetsReady(document);
document.title = 'ready';
