// A sketch, not the library: how a jump over many pages (goToPage) could look.
// Leaves here follow drawn curves, not the paper model, so that a bundle never tangles and hundreds cost what ten do.
import 'le-pli-element/define';
import { canCaptureInCanvas, createCapturer, layoutBook, type Layer, type PageCapture } from 'le-pli';
import { LOOK_RAISED, createSheetRenderer, type Sheet } from '../packages/le-pli/src/render/sheet-renderer';
import { makeBook, scaleType } from './book-pages';

const q = new URLSearchParams(location.search), $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>('canvas'), stage = $<HTMLElement>('#stage'), info = $('#info'), bar = $('#bar');
const state = { display: (q.get('display') ?? 'spread') as 'spread' | 'single', slow: Number(q.get('slow') ?? 1), most: Number(q.get('most') ?? 12), opening: 105, bend: { spread: Number(q.get('bend') ?? 0.6), single: Number(q.get('bend') ?? 0.4) } };
const COUNT = 240, inside = canCaptureInCanvas(canvas), gl = canvas.getContext('webgl2')!;
if (inside) canvas.setAttribute('layoutsubtree', '');
const pages = makeBook(inside ? canvas : $('.pages'), COUNT).map(p => p.el);
for (const el of pages) el.style.display = 'none';
const capturer = createCapturer({ canvas, gl }), renderer = createSheetRenderer(gl), caps = new Map<number, PageCapture>();
const PAPER: [number, number, number] = [0.984, 0.965, 0.918];
const blankTexture = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, blankTexture);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...PAPER.map(v => v * 255), 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
const blank: Layer = { texture: blankTexture, rect: { x: 0, y: 0, width: 1, height: 1 } };

let page = { width: 0, height: 0 }, spine = { x: 0, y: 0 }, dpr = 1;
/** Where the book is open. Spread: leaf `at` lies on the right, page 2·at up. Single: page `at` is shown. */
let at = state.display === 'spread' ? 4 : 5;
const single = () => state.display === 'single', last = () => (single() ? COUNT + 1 : COUNT / 2 + 1), first = () => (single() ? 2 : 1);
const front = (leaf: number) => (single() ? leaf : 2 * leaf), back = (leaf: number) => (single() ? null : 2 * leaf + 1);

function want(i: number | null): Promise<void> {
  if (i === null || !pages[i]) return Promise.resolve();
  const has = caps.get(i); if (has) return has.ready;
  const el = pages[i]; el.style.cssText = `width:${page.width}px;height:${page.height}px`; scaleType(el, page.width);
  const c = capturer.add(el, { index: i, sheet: page }); caps.set(i, c); c.onupdate = draw;
  return c.ready;
}
/** Pages taken in the order they will be seen, some at a time. */
let order = 0;
async function wantInOrder(list: (number | null)[]): Promise<void> {
  const mine = ++order, left = list.filter(i => i !== null && !caps.has(i));
  const one = async (): Promise<void> => { while (left.length && mine === order) await want(left.shift()!); };
  await Promise.all(Array.from({ length: 10 }, one));
}
function keep(list: (number | null)[]): void { for (const [i, c] of caps) if (!list.includes(i)) { c.release(); caps.delete(i); pages[i].style.display = 'none'; } }
let blanks = 0;
const ready = (i: number): Layer | null => { const c = caps.get(i); return c?.texture ? { texture: c.texture, rect: c.rect } : null; };
/** A page that is not there yet flies by as the nearest one that is (of the same side): nobody can read it, and an empty one would show. */
const layer = (i: number | null): Layer | null => {
  if (i === null) return null;
  const own = ready(i); if (own) return own;
  blanks++; let best = -1;
  for (const k of caps.keys()) if ((single() || (k - i) % 2 === 0) && (best < 0 || Math.abs(k - i) < Math.abs(best - i)) && ready(k)) best = k;
  return ready(best) ?? blank;
};

// ---- one leaf's shape: how far each part of it, from the spine (s 0) to the free edge (s 1), has turned ----
const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };
interface Shape { p: number; finger: Finger } // p 0..1: the way across
/** Where the thumb is on the page, in fractions: x from the spine, y from the top; `hold`: how much it holds the paper back. */
interface Finger { x: number; y: number; hold: number }
const COLS = 41, ROWS = 9;
/** `under`, `over`: how many leaves lie below it on the side it leaves and on the side it goes to (paper has a thickness). */
function mesh({ p, finger }: Shape, forward: boolean, under: number, over: number, out: Float32Array): void {
  const thick = 0.6 * (under + (over - under) * smooth(p)) * Math.min(1, 6 * Math.min(p, 1 - p));
  const total = single() ? (state.opening * Math.PI) / 180 : Math.PI, { width, height } = page, step = width / (COLS - 1);
  const bend = state.bend[state.display], lag = finger.hold * bend, mean = 1 / 3 - finger.y + finger.y ** 2, swing = Math.sin(Math.PI * p);
  for (let r = 0; r < ROWS; r++) {
    // At the finger's height the paper is held back; the farther from it, the sooner it comes away.
    const y = r / (ROWS - 1), lean = 0.17 * bend * ((y - finger.y) ** 2 - mean) * swing;
    let x = 0, z = 0; const o = r * COLS * 3; out[o] = 0; out[o + 1] = y * height; out[o + 2] = 0;
    for (let c = 1; c < COLS; c++) {
      // The root leads; what is nearer the finger comes after it, and what is beyond the finger follows as it is.
      const s = Math.min(1, (c - 0.5) / (COLS - 1) / finger.x), turned = smooth((p + lean) * (1 + lag) - lag * s ** 1.4) * total;
      const a = forward ? turned : total - turned;
      x += Math.cos(a) * step; z += Math.sin(a) * step; out[o + c * 3] = x; out[o + c * 3 + 1] = y * height; out[o + c * 3 + 2] = z + thick * Math.min(1, c / 3);
    }
  }
}
const between = (a: number, b: number) => a + (b - a) * Math.random();
/** The thumb for one jump: where it was asked for, or somewhere on the lower part of the page, never the same. */
let asked: { x: number; y: number } | null = q.has('x') ? { x: Number(q.get('x')), y: Number(q.get('y')) } : null;
const thumb = (): Finger => ({ ...(asked ?? { x: between(0.65, 1), y: between(0.55, 1) }), hold: between(0.45, 0.85) });
/** Through one jump the thumb moves a little, from leaf to leaf: never by a jerk, or the leaves would run into each other. */
function fingers(n: number): Finger[] {
  const f = thumb(), dy = between(-0.12, 0.12), dx = between(-0.08, 0.08), dh = between(-0.12, 0.12), turn = between(0, 6.28);
  return Array.from({ length: n }, (_, i) => { const u = Math.sin(turn + i * 0.45); return { x: Math.max(0.4, Math.min(1, f.x + dx * u)), y: clamp(f.y + dy * u), hold: f.hold + dh * u }; });
}

// ---- the jump ----
interface Jump { from: number; to: number; forward: boolean; leaves: number[]; t0: number; total: number; starts: number[]; each: number; fingers: Finger[]; meshes: Float32Array[] }
let jump: Jump | null = null;

/** Which leaves are shown: all of a few; of many the first two (at hand already), the last, and some from between, evenly. */
function pick(from: number, to: number): number[] {
  const n = Math.abs(to - from), shown = Math.min(n, state.most), way = to > from ? 1 : -1, start = to > from ? from : from - 1;
  return Array.from({ length: shown }, (_, i) => start + way * (n === shown || i < 2 ? i : 1 + Math.round(((i - 1) * (n - 2)) / (shown - 2))));
}
/** The first leaf goes alone, those between hurry after it, the last one takes its time; no two jumps in quite the same rhythm. */
function plan(n: number): Pick<Jump, 'starts' | 'each' | 'total' | 'fingers'> {
  const each = 560 * between(0.94, 1.08), span = Math.min(640, 95 * (n - 1)) * between(0.94, 1.08), sway = between(0.08, 0.13);
  const starts = Array.from({ length: n }, (_, i) => { const u = n === 1 ? 0 : i / (n - 1); return span * (u - sway * Math.sin(2 * Math.PI * u)); });
  return { each, starts, total: each + starts[n - 1], fingers: fingers(n) };
}
async function goTo(to: number): Promise<void> {
  to = Math.max(first(), Math.min(last(), to)); if (jump || to === at) return;
  const from = at, forward = to > from, leaves = pick(from, to), t = performance.now();
  // Nothing is waited for: the open pages and their neighbours are there, the rest comes in the order it will be seen.
  const come = leaves.flatMap(l => (forward ? [front(l), back(l)] : [back(l), front(l)])), ends = [front(to), single() ? to - 1 : 2 * to - 1];
  note = ''; void wantInOrder([...come.slice(0, 8), ...ends, ...come.slice(8)]).then(() => { note = `pages in ${(performance.now() - t).toFixed(0)} ms`; });
  frames = []; blanks = 0; lastFrame = 0; jump = { from, to, forward, leaves, t0: performance.now(), ...plan(leaves.length), meshes: leaves.map(() => new Float32Array(COLS * ROWS * 3)) };
  showSpot(); requestAnimationFrame(tick);
}
/** For films: with `film` set the jump's own time is given, not the clock's. */
let film: number | null = null;
const elapsed = (now: number) => film ?? Math.max(0, now - jump!.t0) / state.slow;
let note = '', frames: number[] = [], lastFrame = 0;
function tick(now: number): void {
  if (!jump) return;
  if (lastFrame && now - lastFrame < 200) frames.push(now - lastFrame); lastFrame = now;
  if (film !== null && film < jump.total) { draw(); return; }
  if (elapsed(now) >= jump.total) {
    at = jump.to; const n = jump.leaves.length, ms = jump.total; jump = null; lastFrame = 0; settle();
    info.textContent = `${n} leaves shown, ${ms.toFixed(0)} ms · slowest frame ${Math.max(0, ...frames).toFixed(0)} ms · stand-ins drawn ${blanks} · ${note}`; document.title = 'done'; return;
  }
  draw(); requestAnimationFrame(tick);
}

function draw(): void {
  if (!page.width) return;
  const sheets: Sheet[] = []; let left = single() ? null : 2 * at - 1, under: number | null = front(at), stands = single() ? at - 1 : null;
  if (jump) {
    const t = elapsed(performance.now()), { leaves, forward, starts, each } = jump;
    const shapes = leaves.map((_, i): Shape => ({ p: clamp((t - starts[i]) / each), finger: jump!.fingers[i] }));
    // The side it leaves shows the page the jump goes to only once the last leaf is off it.
    const waiting = shapes.findIndex(s => s.p === 0), lastDone = shapes.reduce((m, s, i) => (s.p === 1 ? i : m), -1);
    const gone = (l: number) => (forward ? front(l) : single() ? l : back(l)), come = (l: number) => (forward ? (single() ? l : back(l)) : front(l));
    const source = waiting >= 0 ? gone(leaves[waiting]) : forward ? front(jump.to) : single() ? jump.to - 1 : 2 * jump.to - 1;
    const landed = lastDone >= 0 ? come(leaves[lastDone]) : forward ? (single() ? jump.from - 1 : 2 * jump.from - 1) : front(jump.from);
    if (forward) { under = source; if (single()) stands = landed; else left = landed; } else { under = landed; if (single()) stands = source; else left = source; }
    // Back to front as seen from above: on the side they leave the first is on top, on the other side the last.
    const flying = shapes.map((s, i) => ({ s, i })).filter(({ s }) => s.p < 1 && s.p > 0).sort((a, b) => (a.s.p < 0.5) !== (b.s.p < 0.5) ? (a.s.p < 0.5 ? -1 : 1) : a.s.p < 0.5 ? b.i - a.i : a.i - b.i);
    for (const { s, i } of flying) {
      mesh(s, forward, leaves.length - 1 - i, i, jump.meshes[i]);
      sheets.push({ layer: layer(front(leaves[i]))!, back: single() ? null : layer(back(leaves[i])), mesh: { cols: COLS, rows: ROWS, positions: jump.meshes[i] }, sheetSize: page, among: true });
    }
  }
  if (single() && stands !== null && stands >= 0) {
    const a = (state.opening * Math.PI) / 180, m = new Float32Array(COLS * ROWS * 3);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const u = (c * page.width) / (COLS - 1); m.set([u * Math.cos(a), (r * page.height) / (ROWS - 1), u * Math.sin(a)], (r * COLS + c) * 3); }
    sheets.unshift({ layer: layer(stands)!, mesh: { cols: COLS, rows: ROWS, positions: m }, sheetSize: page });
  }
  renderer.draw({ sheet: { x: Math.round(spine.x * dpr), y: Math.round(spine.y * dpr), width: Math.round(page.width * dpr), height: Math.round(page.height * dpr) },
    perspective: 0.4, paper: PAPER, left: layer(left), under: layer(under), sheets, look: single() ? LOOK_RAISED : {} });
}
function settle(): void {
  // The neighbours too: a jump starts with them at once.
  const open = single() ? [at, at - 1] : [2 * at - 1, 2 * at], near = single() ? [at + 1, at - 2] : [2 * at + 1, 2 * at + 2, 2 * at - 2, 2 * at - 3];
  void Promise.all(open.map(want)).then(() => { if (!jump) { keep([...open, ...near]); draw(); void wantInOrder(near); } });
  place.textContent = single() ? `p. ${at - 1}` : `pp. ${2 * at - 2}–${2 * at - 1}`;
}
function resize(): void {
  const r = stage.getBoundingClientRect(); dpr = devicePixelRatio || 1; canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const l = layoutBook({ width: r.width, height: r.height }, { display: state.display, aspect: 0.8, room: { top: 70, right: 40, bottom: 50, left: 40 } });
  page = { width: Math.round(l.page.width), height: Math.round(l.page.height) }; spine = { x: Math.round(l.spine.x), y: Math.round(l.spine.y) };
  jump = null; order++; keep([]); settle();
}

// ---- the panel ----
const place = document.createElement('output');
const select = (name: string, options: [string, string][], value: string, set: (v: string) => void) => { const l = document.createElement('label'), s = document.createElement('select'); l.append(name, s); for (const [v, t] of options) s.add(new Option(t, v)); s.value = value; s.onchange = () => set(s.value); bar.append(l); };
select('', [['spread', 'разворот'], ['single', 'одна страница']], state.display, v => { const p = single() ? at : 2 * at; state.display = v as 'spread'; at = Math.max(first(), Math.min(last(), single() ? p : Math.floor(p / 2))); resize(); showBend(); });
select('скорость', [['1', 'обычная'], ['3', '×⅓'], ['8', '×⅛']], String(state.slow), v => { state.slow = Number(v); });
select('листов в воздухе', [['6', 'до 6'], ['12', 'до 12'], ['20', 'до 20']], String(state.most), v => { state.most = Number(v); });
const spot = document.createElement('div'); spot.style.cssText = 'position:absolute;width:36px;height:36px;margin:-18px;border-radius:50%;background:#c8553088;border:2px solid #fff9;pointer-events:none;display:none'; stage.append(spot);
const where = document.createElement('button');
function showSpot(): void {
  where.textContent = asked ? 'палец: здесь (вернуть случайный)' : 'палец: случайно внизу'; spot.style.display = asked ? '' : 'none';
  if (asked) { spot.style.left = `${spine.x + (jump && !jump.forward && !single() ? -1 : 1) * asked.x * page.width}px`; spot.style.top = `${spine.y + asked.y * page.height}px`; }
}
where.onclick = () => { asked = null; showSpot(); }; bar.append(where);
canvas.onclick = e => { const x = Math.abs(e.offsetX - spine.x) / page.width, y = (e.offsetY - spine.y) / page.height; if (x <= 1 && y >= 0 && y <= 1) { asked = { x: Math.max(0.4, x), y }; showSpot(); } };
const bendLabel = document.createElement('label'), bend = document.createElement('input'), bendOut = document.createElement('output');
bend.type = 'range'; bend.min = '0'; bend.max = '1.2'; bend.step = '0.05'; bendLabel.append('изгиб', bend, bendOut); bar.append(bendLabel);
function showBend(): void { bend.value = String(state.bend[state.display]); bendOut.textContent = bend.value; }
bend.oninput = () => { state.bend[state.display] = Number(bend.value); showBend(); draw(); }; showBend();
for (const n of [-100, -10, -3, -1, 1, 3, 10, 100]) { const b = document.createElement('button'); b.textContent = `${n > 0 ? '+' : '−'}${Math.abs(n)}`; b.onclick = () => void goTo(at + n); bar.append(b); }
bar.append(place);
new ResizeObserver(() => { resize(); showSpot(); }).observe(stage);
Object.assign(window, { jumpTo: (n: number) => goTo(at + n), jumpState: state, finger: (x: number, y: number) => { asked = { x, y }; }, meshCost: () => { const m = new Float32Array(COLS * ROWS * 3), f = thumb(), t = performance.now(); for (let i = 0; i < 12000; i++) mesh({ p: (i % 100) / 100, finger: f }, true, 3, 4, m); return (performance.now() - t) / 1000; }, filmAt: (ms: number | null) => { film = ms; if (jump) tick(performance.now()); return jump?.total ?? 0; } });
