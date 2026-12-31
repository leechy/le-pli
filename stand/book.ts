// The book stand: a hard-bound book of generated pages in a <le-pli>. All the turning is the component's; this page
// only builds the pages, scales their type to the page width and offers a few controls.
// ?thickness=0.5&fall=60… : model parameters over the paper's own (the component's unstable `values` property).
import 'le-pli-element/define';
import { LOOK, PAPERS } from 'le-pli';
import { createAutoplay } from 'le-pli/autoplay';
import type { LePliElement } from 'le-pli-element';
import { makeBook, scaleType } from './book-pages';
import { assetsReady } from './fixture';
import { drawSection } from './side-view';
import type { Look, Section } from 'le-pli';

const params = new URLSearchParams(location.search);
// ?pages=200: a longer book (an even number of text pages).
const TEXT_PAGES = Math.max(4, Math.min(1000, 2 * Math.round(Number(params.get('pages') ?? 12) / 2) || 12));
const bar = document.getElementById('bar')!;
const el = document.querySelector('le-pli') as LePliElement;

const book = makeBook(el, TEXT_PAGES);
// ?dress: the cover, the endpapers and the page numbers the component makes itself, from its attributes.
if (params.has('dress')) {
  for (const p of book.filter(p => p.el.hasAttribute('cover') || p.el.hasAttribute('pasted'))) p.el.remove();
  for (const n of el.querySelectorAll('.num')) n.remove();
  const say: Record<string, string> = { 'cover-title': 'La feuille et la main', 'cover-author': 'essai sur la page qui tourne', 'cover-color': '#7a2e2a', 'cover-back': 'A sheet of paper, a hand, and what comes of it.', endpaper: 'marbled', 'page-numbers': '' };
  for (const [name, value] of Object.entries(say)) el.setAttribute(name, params.get(name) ?? value);
  for (const name of ['cover-inset', 'cover-thickness', 'gutter']) if (params.has(name)) el.setAttribute(name, params.get(name)!);
}
const pages = [...el.children].filter((p): p is HTMLElement => p.classList.contains('bk'));
// Light, shadow and focus (renderer), by their own names in the address: lightX, lightY, distance, size, blur, darkness,
// far, fade, shadowLift, focus, self.
const LOOKS = [
  ['lightX', 'lamp ←→', -0.5, 0.5, 0.01, LOOK.light[0]], ['lightY', 'lamp ↑↓', -0.5, 0.5, 0.01, LOOK.light[1]],
  ['distance', 'lamp height', 300, 4000, 50, LOOK.distance], ['size', 'lamp size', 0, 300, 5, LOOK.size],
  ['blur', 'blur at the page', 0, 30, 0.5, LOOK.blur], ['darkness', 'shadow at the page', 0, 0.8, 0.01, LOOK.darkness],
  ['far', 'shadow far up', 0, 0.8, 0.01, LOOK.far], ['fade', 'fades over', 20, 1000, 10, LOOK.fade],
  ['shadowLift', 'edge lift', 0, 10, 0.5, LOOK.lift], ['focus', 'defocus', 0, 6, 0.1, LOOK.focus],
  ['self', 'shade on the leaf', 0, 1, 0.05, LOOK.self],
] as const;
const look: Record<string, number> = Object.fromEntries(LOOKS.map(([key, , , , , v]) => { const s = params.get(key); return [key, s !== null && Number.isFinite(Number(s)) ? Number(s) : v]; }));
// Only what has been set here: the rest is the book's own (it lights one page with the other half raised differently).
const touched = new Set<string>(LOOKS.map(l => l[0]).filter(k => params.has(k)));
const applyLook = (): void => {
  const l: Partial<Look> = {};
  for (const k of ['distance', 'size', 'blur', 'darkness', 'far', 'fade', 'focus', 'self'] as const) if (touched.has(k)) l[k] = look[k];
  if (touched.has('shadowLift')) l.lift = look.shadowLift;
  if (touched.has('lightX') || touched.has('lightY')) l.light = [look.lightX, look.lightY];
  el.look = l;
};
applyLook();
const values: Record<string, number> = {};
for (const [key, value] of params) if (!['paper', 'perspective', 'display', 'interaction', 'tap', 'opening', 'show', 'pages', 'auto', 'scroll', 'gutter', 'page-numbers', ...LOOKS.map(l => l[0])].includes(key) && value !== '' && Number.isFinite(Number(value))) values[key] = Number(value);
el.values = values;
el.paper = params.get('paper') ?? 'book';
el.perspective = Number(params.get('perspective') ?? 0.4);
if (params.get('display') === 'single') el.display = 'single';
const mode = params.get('interaction');
if (mode === 'turn' || mode === 'read' || mode === 'select') el.interaction = mode;
el.tapToTurn = params.has('tap');
el.scrollThrough = params.has('scroll');
if (params.get('closed') === 'side') el.closedPosition = 'side';
if (params.has('opening')) el.opening = Number(params.get('opening'));
if (params.has('show')) el.showThrough = Number(params.get('show'));

// The type follows the page's width, which the component sets: watch one page and scale them all.
// The border box: the padding is in em, so the content box would move with the very type it sets.
new ResizeObserver(([entry]) => { const w = entry.borderBoxSize[0].inlineSize; if (w > 0) for (const p of pages) scaleType(p, w); }).observe(pages[0]);

bar.innerHTML = `
  <a href="./">← stand</a>
  <label>paper <select data-ui=paper>${Object.keys(PAPERS).map(p => `<option${p === el.paper ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
  <label>view <select data-ui=display><option value=spread>spread</option><option value=single${el.display === 'single' ? ' selected' : ''}>single page</option></select></label>
  <label>mode <select data-ui=interaction>${['turn', 'read', 'select'].map(m => `<option${m === el.interaction ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
  <label><input type=checkbox data-ui=tap${el.tapToTurn ? ' checked' : ''}> tap turns</label>
  <label><input type=checkbox data-ui=scroll${el.scrollThrough ? ' checked' : ''}> up and down scrolls</label>
  <label><input type=checkbox data-ui=auto> turns by itself, every <input type=number data-ui=interval min=0.5 max=30 step=0.5 value=${Number(params.get('auto')) || 6} style="width:3.5em"> s</label>
  <label><input type=checkbox data-ui=side${params.has('side') ? ' checked' : ''}> side view</label>
  <label>single page: other half at <output data-out=opening>${el.opening}°</output><input type=range data-ui=opening min=90 max=180 step=1 value=${el.opening}></label>
  <label>shows through <output data-out=show>${el.showThrough}</output><input type=range data-ui=show min=0 max=1 step=0.05 value=${el.showThrough}></label>
  <label>perspective <input type=range data-ui=perspective min=0 max=1 step=0.05 value=${el.perspective}></label>
  <form data-ui=goto><label>go to page <input name=page type=number min=0 max=${el.children.length - 1} value=${el.children.length - 1} style="width:4.5em"></label> <button>go</button></form>
  <label>bend <output data-out=bend>auto</output><input type=range data-ui=bend min=0 max=1.2 step=0.05 value=0.6></label>
  <span data-ui=status></span>
  <span class=looks>${LOOKS.map(([key, label, min, max, step]) => `<label>${label} <output data-out=${key}>${look[key]}</output><input type=range data-look=${key} min=${min} max=${max} step=${step} value=${look[key]}></label>`).join('')}</span>`;
for (const input of bar.querySelectorAll<HTMLInputElement>('[data-look]')) input.oninput = () => {
  const key = input.dataset.look!; look[key] = Number(input.value); touched.add(key);
  bar.querySelector(`[data-out=${key}]`)!.textContent = input.value; applyLook();
};
const ui = <T extends HTMLElement>(name: string): T => bar.querySelector<T>(`[data-ui=${name}]`)!;
ui<HTMLSelectElement>('paper').onchange = e => { el.paper = (e.target as HTMLSelectElement).value; };
ui<HTMLSelectElement>('display').onchange = e => { el.display = (e.target as HTMLSelectElement).value as 'single' | 'spread'; status(); };
ui<HTMLSelectElement>('interaction').onchange = e => { el.interaction = (e.target as HTMLSelectElement).value as 'turn' | 'read' | 'select'; };
let bend: number | undefined;
ui<HTMLInputElement>('bend').oninput = e => { bend = Number((e.target as HTMLInputElement).value); bar.querySelector('[data-out=bend]')!.textContent = String(bend); };
ui<HTMLFormElement>('goto').onsubmit = e => { e.preventDefault(); el.goToPage(Number(new FormData(e.target as HTMLFormElement).get('page')), { bend }); };
// Turning by itself (?auto, or ?auto=2 for every 2 s): a touch on the book stops it, the box starts it again.
let auto: ReturnType<typeof createAutoplay> | null = null;
function autoplay(on: boolean): void {
  auto?.dispose(); auto = null; ui<HTMLInputElement>('auto').checked = on; if (!on) return;
  auto = createAutoplay(el, { interval: Number(ui<HTMLInputElement>('interval').value) * 1000, onchange: running => { ui<HTMLInputElement>('auto').checked = running; } });
  auto.start();
}
ui<HTMLInputElement>('auto').onchange = e => autoplay((e.target as HTMLInputElement).checked);
ui<HTMLInputElement>('interval').onchange = () => { if (auto?.running) autoplay(true); };
if (params.has('auto')) autoplay(true);
ui<HTMLInputElement>('scroll').onchange = e => { el.scrollThrough = (e.target as HTMLInputElement).checked; };
ui<HTMLInputElement>('tap').onchange = e => { el.tapToTurn = (e.target as HTMLInputElement).checked; };
ui<HTMLInputElement>('side').onchange = e => { sideView((e.target as HTMLInputElement).checked); };
ui<HTMLInputElement>('opening').oninput = e => { el.opening = Number((e.target as HTMLInputElement).value); bar.querySelector('[data-out=opening]')!.textContent = `${el.opening}°`; };
ui<HTMLInputElement>('show').oninput = e => { el.showThrough = Number((e.target as HTMLInputElement).value); bar.querySelector('[data-out=show]')!.textContent = String(el.showThrough); };
ui<HTMLInputElement>('perspective').oninput = e => { el.perspective = Number((e.target as HTMLInputElement).value); };

// ---- side view: the turning leaf from the page's bottom edge, the finger, and where the finger and the free edge
// have been during the turn (?side opens it) ----
const side = document.createElement('canvas');
side.width = 720; side.height = 240;
side.className = 'side'; side.hidden = true; bar.after(side);
const fingerTrail: [number, number][] = [], edgeTrail: [number, number][] = [];
let lastShot: { points: Float32Array; finger: Section['finger']; pageWidth: number } | null = null;
let sideFrame = 0;
el.addEventListener('turnstart', () => { fingerTrail.length = edgeTrail.length = 0; });
function sideTick(): void {
  sideFrame = requestAnimationFrame(sideTick);
  const s = el.section;
  if (s) {
    const m = s.mirror ? -1 : 1, src = s.section.points, points = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 2) { points[i] = src[i] * m; points[i + 1] = src[i + 1]; }
    const f = s.section.finger, finger = f ? { ...f, x: f.x * m } : null;
    if (finger) fingerTrail.push([finger.x, finger.z - finger.radius]);
    edgeTrail.push([points[points.length - 2], points[points.length - 1]]);
    lastShot = { points, finger, pageWidth: s.pageWidth };
  }
  const ctx = side.getContext('2d')!;
  ctx.clearRect(0, 0, side.width, side.height);
  if (!lastShot) { ctx.fillStyle = '#fbf6ea'; ctx.fillRect(0, 0, side.width, side.height); ctx.fillStyle = '#7a6a55'; ctx.fillText('turn a page', 12, 20); return; }
  const box = { x: 0, y: 0, width: side.width, height: side.height }, w = lastShot.pageWidth;
  drawSection(ctx, { points: lastShot.points, finger: lastShot.finger }, w, box, s ? '' : 'last turn');
  // The same frame as drawSection: the spine in the middle, the page at 80% of the height.
  const k = (box.width * 0.46) / w, X = (x: number) => box.width / 2 + x * k, Y = (z: number) => box.height * 0.8 - z * k;
  const trail = (pts: [number, number][], colour: string, dash: number[]) => {
    if (pts.length < 2) return;
    ctx.save(); ctx.strokeStyle = colour; ctx.lineWidth = 1.2; ctx.setLineDash(dash); ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); ctx.stroke(); ctx.restore();
  };
  if (el.display === 'single' && el.opening < 180) { // the half of the book that is not shown
    const a = (el.opening * Math.PI) / 180; ctx.save(); ctx.strokeStyle = '#c9b99a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(Math.cos(a) * w), Y(Math.sin(a) * w)); ctx.stroke(); ctx.restore();
  }
  trail(edgeTrail, '#9a8a70', [4, 3]);
  trail(fingerTrail, '#c0392b', []);
  ctx.fillStyle = '#7a6a55'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('— finger (bottom of it)   - - free edge', box.width - 8, 14);
}
function sideView(on: boolean): void {
  side.hidden = !on; document.body.classList.toggle('side', on);
  if (on && !sideFrame) sideTick(); else if (!on) { cancelAnimationFrame(sideFrame); sideFrame = 0; }
}
sideView(params.has('side'));

/** Text page numbers lying open, or the cover. */
function status(): void {
  const open = el.display === 'spread' ? [el.page % 2 ? el.page : el.page - 1, el.page % 2 ? el.page + 1 : el.page] : [el.page];
  const numbers = open.map(i => book.find(b => b.el === el.children[i])?.number ?? 0).filter(n => n > 0);
  ui('status').textContent = el.page === 0 ? 'cover' : el.page >= el.children.length - 1 && !numbers.length ? 'back cover'
    : numbers.length ? `${numbers.length > 1 ? 'pp.' : 'p.'} ${numbers.join('–')} of ${TEXT_PAGES}` : 'endpaper';
}
el.addEventListener('pagechange', status);
status();

await assetsReady(document);
document.title = 'ready';
