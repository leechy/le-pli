// The stand's scene: three book pages, their capture, the sheet renderer, pointer input and the fixed-step loop.
// With HTML-in-Canvas the pages live inside the canvas and the canvas always draws them. Elsewhere the pages are
// plain HTML and the canvas is shown only from the first touch until the sheet has settled.
import { createCapturer } from '../packages/le-pli/src/capture';
import { supportsHtmlInCanvas } from '../packages/le-pli/src/capture/html-in-canvas';
import type { PageCapture, Size } from '../packages/le-pli/src/capture/types';
import { STEP, checksum, pointersAt, stepTime, type PaperModel, type Settled } from '../packages/le-pli/src/paper';
import { createSheetRenderer } from '../packages/le-pli/src/render/sheet-renderer';
import { assetsReady, makePage } from './fixture';
import type { PointerEventRecord } from './recording';

export interface SceneOptions {
  host: HTMLElement; model: PaperModel; values: Record<string, number>; perspective: number;
  /** Fixed sheet size (used to replay a recording at the size it was made). Default: 600×800, or less to fit the host. */
  sheet?: Size;
  /** After a gesture that ended with the page lying back, touches do not grab the paper for this long, ms. Default 0. */
  pauseMs?: number;
  /** How pages are captured: `auto` (default) or always the foreignObject fallback. */
  capture?: 'auto' | 'foreign-object';
}
/** How a gesture ended. `unsettled`: the sheet had not come to rest 5 s after the last event (a replay then reports null). */
export type Outcome = Settled | 'unsettled';
export interface GestureResult {
  events: PointerEventRecord[]; durationMs: number; settled: Outcome; sheet: Size; steps: number; checksum: string;
  /** Set by the stand's UI: made under the finger (true) or replayed from a recording (false). */
  live?: boolean;
}
export interface StandScene {
  /** Index of the page on top: 0, 1 or 2. */
  readonly current: number;
  /** The model in use (read its mesh or section while it runs). */
  readonly model: PaperModel;
  /** See SceneOptions.pauseMs. */
  pauseMs: number;
  /** Called after every frame drawn, during a gesture and at rest. */
  onframe: (() => void) | null;
  readonly sheet: Size;
  /** When false, touches do not start new gestures; a gesture in progress, play() and frameAt() still run. Default true. */
  enabled: boolean;
  setModel(model: PaperModel, values: Record<string, number>): void;
  setPerspective(value: number): void;
  /** After the sheet settled; not called for a cancelled gesture. */
  ongesture: ((result: GestureResult) => void) | null;
  /** Plays recorded events in real time as if they were live; resolves when the sheet has settled, rejects if it is cancelled (resize, reset, another replay). */
  play(events: readonly PointerEventRecord[]): Promise<GestureResult>;
  /** The scene as it is after `steps` fixed steps of the given events, as a PNG data URL (for filmstrips). */
  frameAt(events: readonly PointerEventRecord[], steps: number): string;
  /** Events of the gesture in progress under the finger, or null. */
  liveEvents(): readonly PointerEventRecord[] | null;
  /** Where the flat sheet lies on screen, CSS pixels in client coordinates. */
  sheetRect(): { x: number; y: number; width: number; height: number };
  /** Flat sheet, first page on top. */
  reset(): void;
  dispose(): void;
}

const HEADINGS = ['Chapitre trois. Le papier', 'Chapitre quatre. Le geste', 'Chapitre cinq. L’enregistrement'];
const PAPER: [number, number, number] = [0.984, 0.965, 0.918]; // #fbf6ea, the fixture's page colour
const MARGIN = 40; // room above and below the page for the lifted sheet
const MAX_SETTLE_MS = 5000;

interface Gesture {
  events: PointerEventRecord[]; start: number; steps: number;
  /** Live gestures take events from the pointer; a replay has them all from the start. */
  live: boolean; done?: (r: GestureResult) => void; fail?: (e: Error) => void; lastEventAt: number;
}

export async function createScene(options: SceneOptions): Promise<StandScene> {
  const { host } = options;
  let { model, values, perspective } = options;
  host.style.position = 'relative'; host.style.touchAction = 'none'; host.style.userSelect = 'none';
  (host.style as unknown as Record<string, string>).webkitUserSelect = 'none';

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block';
  host.append(canvas);
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl) throw new Error('this browser has no WebGL2');
  const backend = options.capture ?? 'auto';
  const hic = backend !== 'foreign-object' && supportsHtmlInCanvas(gl);

  // Each page sits in a wrapper: hiding the wrapper hides the page without touching the page's own styles,
  // which the fallback capture would copy into its clone.
  const wrappers: HTMLElement[] = [], pages: HTMLElement[] = [];
  for (const heading of HEADINGS) {
    const w = document.createElement('div'); w.style.cssText = 'position:absolute;left:0;top:0';
    (hic ? canvas : host).append(w);
    wrappers.push(w); pages.push(makePage(w, heading));
  }
  await assetsReady(host);

  let sheet: Size = { width: 600, height: 800 };
  let device = { x: 0, y: 0, width: 0, height: 0 }; // the sheet in the canvas, device px
  let current = 0, gesture: Gesture | null = null, frame = 0, disposed = false, onCanvas = hic, restUntil = 0;

  function layout(): void {
    const dpr = devicePixelRatio, hostWidth = host.clientWidth;
    const width = options.sheet?.width ?? Math.max(120, Math.min(600, Math.floor(hostWidth - 16)));
    sheet = { width, height: options.sheet?.height ?? Math.round((width * 4) / 3) };
    host.style.height = `${sheet.height + 2 * MARGIN}px`;
    canvas.width = Math.round(hostWidth * dpr); canvas.height = Math.round((sheet.height + 2 * MARGIN) * dpr);
    // One canvas pixel per device pixel, also at fractional ratios: a canvas stretched by a fraction of a pixel
    // would blur and shift the flat sheet against the HTML page it replaces.
    canvas.style.width = `${canvas.width / dpr}px`; canvas.style.height = `${canvas.height / dpr}px`;
    // On a wide host the sheet moves right, to leave room for a turned page lying left of the spine;
    // on one twice as wide as the sheet the spine sits in the middle, like an open book.
    const sheetPx = Math.round(sheet.width * dpr), free = canvas.width - sheetPx;
    const left = canvas.width >= 2 * sheetPx ? canvas.width / 2 : Math.max(free / 2, free - 16 * dpr);
    device = { x: Math.round(left), y: Math.round(MARGIN * dpr), width: Math.round(sheet.width * dpr), height: Math.round(sheet.height * dpr) };
    for (const [i, p] of pages.entries()) {
      p.style.width = `${sheet.width}px`; p.style.height = `${sheet.height}px`;
      // Plain HTML pages lie exactly where the canvas draws the flat sheet.
      if (!hic) { wrappers[i].style.left = `${device.x / dpr}px`; wrappers[i].style.top = `${device.y / dpr}px`; }
    }
  }
  layout();

  let capturer = createCapturer({ canvas, gl, backend });
  let captures: PageCapture[] = pages.map((el, index) => capturer.add(el, { index, sheet }));
  await Promise.all(captures.map(c => c.ready));
  let renderer = createSheetRenderer(gl);

  function draw(): void {
    const top = captures[current], under = captures[(current + 1) % captures.length];
    if (!top.texture) return;
    queueMicrotask(() => { if (!disposed) scene.onframe?.(); });
    renderer.draw({
      sheet: device, perspective, paper: PAPER,
      under: under.texture ? { texture: under.texture, rect: under.rect } : null,
      sheets: [{ layer: { texture: top.texture, rect: top.rect }, mesh: model.mesh, sheetSize: sheet }],
    });
  }
  /** Who shows the page: the canvas (during a gesture; always with HTML-in-Canvas) or the plain HTML underneath. */
  function show(useCanvas: boolean): void {
    onCanvas = hic || useCanvas;
    canvas.style.visibility = onCanvas ? 'visible' : 'hidden';
    if (!hic) for (const [i, w] of wrappers.entries()) w.style.visibility = !onCanvas && i === current ? 'visible' : 'hidden';
  }
  function rest(): void { model.reset(sheet, values); draw(); show(false); }
  rest();
  // Textures can change at any time (fonts, late images, a resize): keep the resting picture current.
  function follow(): void {
    capturer.onaftercapture = () => { if (!gesture) draw(); };
    for (const c of captures) c.onupdate = () => { if (!gesture) draw(); };
  }
  follow();

  // A lost WebGL context (a backgrounded tab on a phone) takes every texture and program with it.
  function onLost(e: Event): void { e.preventDefault(); cancel(); active.clear(); }
  async function onRestored(): Promise<void> {
    renderer.dispose(); capturer.dispose();
    capturer = createCapturer({ canvas, gl: gl!, backend }); renderer = createSheetRenderer(gl!);
    captures = pages.map((el, index) => capturer.add(el, { index, sheet }));
    await Promise.all(captures.map(c => c.ready));
    if (disposed) return;
    follow(); if (!gesture) rest();
  }
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', () => { void onRestored(); });

  const scene: StandScene = {
    get current() { return current; },
    get sheet() { return sheet; },
    enabled: true,
    ongesture: null,
    onframe: null,
    pauseMs: options.pauseMs ?? 0,
    get model() { return model; },
    setModel(m, v) { cancel(); model = m; values = v; rest(); },
    setPerspective(v) { perspective = v; if (!gesture) draw(); },
    liveEvents() { return gesture?.live ? gesture.events : null; },
    sheetRect() {
      const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio;
      return { x: r.left + device.x / dpr, y: r.top + device.y / dpr, width: sheet.width, height: sheet.height };
    },
    play(events) {
      cancel(); model.reset(sheet, values);
      return new Promise<GestureResult>((done, fail) => {
        gesture = { events: events.map(e => ({ ...e })), start: performance.now(), steps: 0, live: false, done, fail, lastEventAt: events.length ? events[events.length - 1].t : 0 };
        draw(); show(true); schedule();
      });
    },
    frameAt(events, steps) {
      cancel(); model.reset(sheet, values);
      for (let n = 1; n <= steps; n++) model.step(STEP, pointersAt(events, stepTime(n)));
      draw();
      const png = canvas.toDataURL();
      rest();
      return png;
    },
    reset() { cancel(); current = 0; rest(); },
    dispose() {
      disposed = true; cancel(); cancelAnimationFrame(frame); resizes.disconnect();
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) host.removeEventListener(type, onPointer);
      renderer.dispose(); capturer.dispose(); canvas.remove(); for (const w of wrappers) w.remove();
    },
  };

  function cancel(): void {
    const g = gesture;
    if (!g) return;
    gesture = null; cancelAnimationFrame(frame);
    g.fail?.(new Error('replay cancelled')); // a waiting play() must not hang
  }
  function schedule(): void { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); }

  function tick(): void {
    const g = gesture;
    if (!g || disposed || gl!.isContextLost()) return;
    // Run every fixed step that is due. There is deliberately no cap per frame: a replay runs them all too.
    const due = Math.floor((performance.now() - g.start) / (STEP * 1000));
    let settled: Outcome | null = null;
    while (g.steps < due) {
      const t = stepTime(++g.steps);
      const down = pointersAt(g.events, t);
      model.step(STEP, down);
      const over = !g.live || down.length === 0; // a live gesture cannot end while a finger is still down
      if (over && t >= g.lastEventAt && (model.settled || t > g.lastEventAt + MAX_SETTLE_MS)) { settled = model.settled ?? 'unsettled'; break; }
    }
    draw();
    if (!settled) { schedule(); return; }
    const result: GestureResult = { events: g.events, durationMs: stepTime(g.steps), settled, sheet: { ...sheet }, steps: g.steps, checksum: checksum(model.mesh.positions) };
    gesture = null;
    if (settled === 'flipped') current = (current + 1) % captures.length;
    if (settled === 'returned') restUntil = performance.now() + scene.pauseMs; // "I let go": no new grab for a moment
    rest();
    if (g.done) g.done(result); else scene.ongesture?.(result);
  }

  // ---- pointer input ----
  const active = new Set<number>();
  function onPointer(e: PointerEvent): void {
    const r = scene.sheetRect(), x = e.clientX - r.x, y = e.clientY - r.y;
    if (e.type === 'pointerdown') {
      if (gl!.isContextLost()) return;
      if (gesture && !gesture.live) return; // a replay is running
      if (!gesture) {
        if (!scene.enabled || performance.now() < restUntil) return;
        if (x < 0 || y < 0 || x > r.width || y > r.height) return; // only a touch on the page grabs the paper
        model.reset(sheet, values);
        gesture = { events: [], start: e.timeStamp, steps: 0, live: true, lastEventAt: 0 };
        draw(); show(true); schedule();
      }
      active.add(e.pointerId);
      try { host.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    } else if (!active.has(e.pointerId)) return;
    const g = gesture;
    if (!g || !g.live) { active.delete(e.pointerId); return; }
    const type = e.type === 'pointerdown' ? 'down' : e.type === 'pointermove' ? 'move' : e.type === 'pointerup' ? 'up' : 'cancel';
    const batch = type === 'move' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of batch.length ? batch : [e]) {
      // Never stamp an event earlier than a step that has already run, or a replay (which sees every event up front)
      // would apply it sooner than the live gesture did.
      const floor = g.steps ? stepTime(g.steps) + 0.001 : 0;
      const t = Math.max(c.timeStamp - g.start, g.lastEventAt, floor);
      g.events.push({ t, id: e.pointerId, type, x: c.clientX - r.x, y: c.clientY - r.y, pointerType: e.pointerType, pressure: c.pressure });
      g.lastEventAt = t;
    }
    if (type === 'up' || type === 'cancel') active.delete(e.pointerId);
    e.preventDefault();
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) host.addEventListener(type, onPointer);

  // ---- resize ----
  let lastWidth = host.clientWidth, lastRatio = devicePixelRatio;
  const resizes = new ResizeObserver(() => {
    if (host.clientWidth === lastWidth && devicePixelRatio === lastRatio) return;
    lastWidth = host.clientWidth; lastRatio = devicePixelRatio;
    // A gesture made for the old size is void: drop it without reporting.
    cancel(); active.clear();
    layout();
    captures = pages.map((el, index) => capturer.add(el, { index, sheet }));
    void Promise.all(captures.map(c => c.refresh())).then(() => { if (!gesture && !disposed) rest(); });
    rest();
  });
  resizes.observe(host);

  return scene;
}
