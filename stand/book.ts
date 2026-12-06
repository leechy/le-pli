// The book stand: an open book of generated pages. A touch on the right page turns it forward (to the left),
// a touch on the left page turns it back (to the right): the same paper model, mirrored about the spine.
// Leaf i carries page 2i+1 on its front and page 2i+2 on its back; spread k shows pages 2k (left) and 2k+1 (right).
import { createCapturer } from '../packages/le-pli/src/capture';
import { supportsHtmlInCanvas } from '../packages/le-pli/src/capture/html-in-canvas';
import type { PageCapture, Size } from '../packages/le-pli/src/capture/types';
import { PAPERS, STEP, defaults, models, pointersAt, stepTime, type PaperModel, type TimedEvent } from '../packages/le-pli/src/paper';
import { createSheetRenderer, type Layer } from '../packages/le-pli/src/render/sheet-renderer';
import { makeBook, sizePage } from './book-pages';
import { assetsReady } from './fixture';

const TEXT_PAGES = 12;
const PAPER: [number, number, number] = [0.984, 0.965, 0.918];
const MARGIN = 40;
const MAX_SETTLE_MS = 5000;
type Paper = keyof typeof PAPERS;

const params = new URLSearchParams(location.search);
const host = document.getElementById('book')!;
const bar = document.getElementById('bar')!;

host.style.position = 'relative'; host.style.touchAction = 'none'; host.style.userSelect = 'none';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:absolute;left:0;top:0;display:block';
host.append(canvas);
const gl = canvas.getContext('webgl2')!;
const backend = params.get('capture') === 'fo' ? 'foreign-object' : 'auto';
const hic = backend !== 'foreign-object' && supportsHtmlInCanvas(gl);

// With HTML-in-Canvas the pages live inside the canvas; otherwise they sit in the host, unseen, and are copied.
// Opacity, not visibility: visibility is inherited, and the fallback copies the pages' computed styles.
const shelf = document.createElement('div');
shelf.style.cssText = `position:absolute;left:0;top:0;${hic ? '' : 'opacity:0;pointer-events:none'}`;
(hic ? canvas : host).append(shelf);
const book = makeBook(shelf, TEXT_PAGES), pages = book.map(p => p.el);
const PAGES = pages.length, LEAVES = PAGES / 2;
await assetsReady(host);

let paper: Paper = (params.get('paper') as Paper | null) ?? 'book';
// The covers are hard (the board model); every other leaf is paper (the rod model).
const paperModel: PaperModel = models.rod(), boardModel: PaperModel = models.board();
const modelOf = (leaf: number): PaperModel => (leaf === 0 || leaf === LEAVES - 1 ? boardModel : paperModel);
let model: PaperModel = paperModel;
/** The model's defaults, the chosen paper, then any parameter given in the address (?thickness=0.5&fall=60…). */
function values(): Record<string, number> {
  const v: Record<string, number> = { ...defaults(model), ...(model === paperModel ? PAPERS[paper] : {}) };
  for (const key of Object.keys(v)) { const s = params.get(key); if (s !== null && Number.isFinite(Number(s))) v[key] = Number(s); }
  return v;
}

let sheet: Size = { width: 600, height: 800 };
let device = { x: 0, y: 0, width: 0, height: 0 };
function layout(): void {
  const dpr = devicePixelRatio, hostWidth = host.clientWidth;
  const room = Math.max(160, innerHeight - bar.offsetHeight - 2 * MARGIN - 8);
  const width = Math.max(100, Math.min(600, Math.floor((hostWidth - 16) / 2), Math.floor((room * 3) / 4)));
  sheet = { width, height: Math.round((width * 4) / 3) };
  host.style.height = `${sheet.height + 2 * MARGIN}px`;
  canvas.width = Math.round(hostWidth * dpr); canvas.height = Math.round((sheet.height + 2 * MARGIN) * dpr);
  canvas.style.width = `${canvas.width / dpr}px`; canvas.style.height = `${canvas.height / dpr}px`;
  device = { x: Math.round(canvas.width / 2), y: Math.round(MARGIN * dpr), width: Math.round(sheet.width * dpr), height: Math.round(sheet.height * dpr) };
  for (const p of pages) sizePage(p, sheet.width, sheet.height);
}
layout();

let capturer = createCapturer({ canvas, gl, backend });
let captures: PageCapture[] = [];
async function captureAll(): Promise<void> {
  captures = pages.map((el, index) => capturer.add(el, { index, sheet }));
  await Promise.all(captures.map(c => c.ready));
}
await captureAll();
let renderer = createSheetRenderer(gl);

let spread = 0;
interface Gesture { events: TimedEvent[]; start: number; steps: number; lastEventAt: number; back: boolean }
let gesture: Gesture | null = null, frame = 0;

const layer = (page: number): Layer | null => {
  const c = captures[page - 1];
  return c?.texture ? { texture: c.texture, rect: c.rect } : null;
};
/** Page numbers lying open, 0 for none. */
const leftOf = (k: number): number => (k > 0 ? 2 * k : 0);
const rightOf = (k: number): number => (k < LEAVES ? 2 * k + 1 : 0);

function draw(): void {
  const g = gesture;
  if (!g) {
    renderer.draw({ sheet: device, perspective: perspective(), paper: PAPER, left: layer(leftOf(spread)), under: layer(rightOf(spread)), top: null });
  } else if (!g.back) {
    // Forward: the right page lifts; under it the next spread's right page, its back is the next left page.
    const front = layer(rightOf(spread)), back = layer(rightOf(spread) + 1);
    renderer.draw({ sheet: device, perspective: perspective(), paper: PAPER, left: layer(leftOf(spread)), under: layer(rightOf(spread + 1)),
      top: front ? { layer: front, back, mesh: model.mesh, sheetSize: sheet } : null });
  } else {
    const front = layer(leftOf(spread)), back = layer(leftOf(spread) - 1);
    renderer.draw({ sheet: device, perspective: perspective(), paper: PAPER, left: layer(leftOf(spread - 1)), under: layer(rightOf(spread)),
      top: front ? { layer: front, back, mesh: model.mesh, sheetSize: sheet, mirror: true } : null });
  }
  status();
}

function schedule(): void { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); }
function tick(): void {
  const g = gesture;
  if (!g || gl.isContextLost()) return;
  const due = Math.floor((performance.now() - g.start) / (STEP * 1000));
  let done = false;
  while (g.steps < due) {
    const t = stepTime(++g.steps);
    const down = pointersAt(g.events, t).map(p => (g.back ? { ...p, x: -p.x } : p));
    model.step(STEP, down);
    if (down.length === 0 && active.size === 0 && t >= g.lastEventAt && (model.settled || t > g.lastEventAt + MAX_SETTLE_MS)) { done = true; break; }
  }
  if (done) {
    if (model.settled === 'flipped') spread += g.back ? -1 : 1;
    gesture = null; model.reset(sheet, values());
  }
  draw();
  if (!done) schedule();
}

// ---- pointer input: x is measured from the spine, y from the top of the pages ----
const active = new Set<number>();
function onPointer(e: PointerEvent): void {
  const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio;
  const x = e.clientX - (r.left + device.x / dpr), y = e.clientY - (r.top + device.y / dpr);
  if (e.type === 'pointerdown') {
    if (gl.isContextLost()) return;
    if (!gesture) {
      if (y < 0 || y > sheet.height || Math.abs(x) > sheet.width) return;
      const back = x < 0;
      if (back ? !leftOf(spread) : !rightOf(spread)) return; // no page there
      model = modelOf(back ? spread - 1 : spread); model.reset(sheet, values());
      gesture = { events: [], start: e.timeStamp, steps: 0, lastEventAt: 0, back };
      schedule();
    }
    active.add(e.pointerId);
    try { host.setPointerCapture(e.pointerId); } catch { /* already gone */ }
  } else if (!active.has(e.pointerId)) return;
  const g = gesture;
  if (!g) { active.delete(e.pointerId); return; }
  const type = e.type === 'pointerdown' ? 'down' : e.type === 'pointermove' ? 'move' : e.type === 'pointerup' ? 'up' : 'cancel';
  const batch = type === 'move' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const c of batch.length ? batch : [e]) {
    const floor = g.steps ? stepTime(g.steps) + 0.001 : 0;
    const t = Math.max(c.timeStamp - g.start, g.lastEventAt, floor);
    g.events.push({ t, id: e.pointerId, type, x: c.clientX - (r.left + device.x / dpr), y: c.clientY - (r.top + device.y / dpr) });
    g.lastEventAt = t;
  }
  if (type === 'up' || type === 'cancel') active.delete(e.pointerId);
  e.preventDefault();
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) host.addEventListener(type, onPointer);

// ---- controls ----
bar.innerHTML = `
  <a href="./">← стенд</a>
  <label>бумага <select data-ui=paper>${Object.keys(PAPERS).map(p => `<option${p === paper ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
  <label>перспектива <input type=range data-ui=perspective min=0 max=1 step=0.05 value=${params.get('perspective') ?? 0.4}></label>
  <span data-ui=status></span>`;
const paperSelect = bar.querySelector<HTMLSelectElement>('[data-ui=paper]')!;
const perspectiveInput = bar.querySelector<HTMLInputElement>('[data-ui=perspective]')!;
const statusEl = bar.querySelector<HTMLElement>('[data-ui=status]')!;
function perspective(): number { return Number(perspectiveInput.value); }
function status(): void {
  const name = (page: number): string => (page ? (book[page - 1].number ? String(book[page - 1].number) : '') : ''); // endpapers have no number
  const l = name(leftOf(spread)), r = name(rightOf(spread));
  statusEl.textContent = spread === 0 ? 'обложка' : spread === LEAVES ? 'задняя обложка' : `стр. ${[l, r].filter(Boolean).join('–')} из ${TEXT_PAGES}`;
}
paperSelect.onchange = () => { paper = paperSelect.value as Paper; if (!gesture) model.reset(sheet, values()); };
perspectiveInput.oninput = () => { if (!gesture) draw(); };

// Textures can change at any time (fonts, late images): keep the resting picture current.
function follow(): void {
  capturer.onaftercapture = () => { if (!gesture) draw(); };
  for (const c of captures) c.onupdate = () => { if (!gesture) draw(); };
}
follow();
model.reset(sheet, values());
draw();

let lastWidth = host.clientWidth, lastHeight = innerHeight;
new ResizeObserver(() => {
  if (host.clientWidth === lastWidth && innerHeight === lastHeight) return;
  lastWidth = host.clientWidth; lastHeight = innerHeight;
  gesture = null; active.clear(); cancelAnimationFrame(frame);
  layout(); model.reset(sheet, values());
  void captureAll().then(() => { follow(); draw(); });
  draw();
}).observe(host);

canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gesture = null; active.clear(); });
canvas.addEventListener('webglcontextrestored', () => {
  renderer.dispose(); capturer.dispose();
  capturer = createCapturer({ canvas, gl, backend }); renderer = createSheetRenderer(gl);
  void captureAll().then(() => { follow(); draw(); });
});

declare global { interface Window { book: { readonly spread: number; readonly sheet: Size } } }
window.book = { get spread() { return spread; }, get sheet() { return sheet; } };
document.title = 'ready';
