// Does the capture module work in this browser? Captures one book page, shows its texture next to the live page
// and saves a report, so that a phone can be checked just by opening this page.
import { createCapturer } from '../packages/le-pli/src/capture';
import { supportsHtmlInCanvas } from '../packages/le-pli/src/capture/html-in-canvas';
import { createSheetRenderer } from '../packages/le-pli/src/render/sheet-renderer';
import { SHEET, assetsReady, makePage, textureToCanvas } from './fixture';
import { newId, type CheckReport } from './recording';
import { store } from './store';

const $ = (sel: string): HTMLElement => document.querySelector<HTMLElement>(sel)!;
const results: Record<string, unknown> = { webgl2: false, htmlInCanvas: false, backend: null, size: null, rect: null, readyMs: null, maxTextureSize: null, error: null };
const report: CheckReport = {
  version: 1, id: newId(), createdAt: new Date().toISOString(),
  device: { ua: navigator.userAgent.slice(0, 512), dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight } },
  results,
};

/** What a captured texture actually holds, from a coarse grid of its pixels: how many are not empty, how bright, how varied. */
function describe(shot: HTMLCanvasElement): { filled: number; brightness: number; colours: number } {
  const ctx = shot.getContext('2d')!, seen = new Set<number>();
  let filled = 0, light = 0, n = 0;
  for (let gy = 0; gy < 32; gy++) for (let gx = 0; gx < 24; gx++) {
    const [r, g, b, a] = ctx.getImageData(Math.floor(((gx + 0.5) * shot.width) / 24), Math.floor(((gy + 0.5) * shot.height) / 32), 1, 1).data;
    n++; if (a > 0) filled++; light += (r + g + b) / 3; seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }
  return { filled: Math.round((filled / n) * 100) / 100, brightness: Math.round(light / n), colours: seen.size };
}

/** The same summary for what is on the WebGL canvas right now. */
function describeCanvas(gl: WebGL2RenderingContext): { filled: number; brightness: number; colours: number; glError: number } {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), seen = new Set<number>();
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let filled = 0, light = 0, n = 0;
  for (let gy = 0; gy < 32; gy++) for (let gx = 0; gx < 24; gx++) {
    const i = (Math.floor(((gy + 0.5) * h) / 32) * w + Math.floor(((gx + 0.5) * w) / 24)) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
    n++; if (px[i + 3] > 0) filled++; light += (r + g + b) / 3; seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }
  return { filled: Math.round((filled / n) * 100) / 100, brightness: Math.round(light / n), colours: seen.size, glError: gl.getError() };
}

try {
  const ref = makePage($('#ref'));
  const canvas = document.createElement('canvas');
  canvas.width = SHEET.width * devicePixelRatio; canvas.height = SHEET.height * devicePixelRatio;
  const stage = $('#stage'); stage.append(canvas);
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('no WebGL2 context');
  results.webgl2 = true;
  results.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const hic = supportsHtmlInCanvas(gl);
  results.htmlInCanvas = hic;
  // With HTML-in-Canvas the page lives inside the canvas; elsewhere it is ordinary HTML next to it.
  const el = makePage(hic ? canvas : stage);
  if (!hic) el.style.cssText = 'position:absolute;left:-10000px'; // the fallback clones the element, so it may sit off screen
  await assetsReady();

  const started = performance.now();
  const capturer = createCapturer({ canvas, gl });
  const page = capturer.add(el, { index: 0, sheet: SHEET });
  const state = await Promise.race([page.ready.then(() => 'ready'), new Promise<string>(r => setTimeout(() => r('timeout'), 10000))]);
  results.readyMs = Math.round(performance.now() - started);
  results.backend = page.backend; results.size = { ...page.size }; results.rect = { ...page.rect };
  if (state === 'timeout') throw new Error('capture did not become ready within 10 s');
  if (!page.texture) throw new Error('capture finished without a texture');
  const shot = textureToCanvas(gl, page.texture, page.size); shot.id = 'shot';
  $('#out').append(shot);
  results.pixels = describe(shot);
  // Does the sheet renderer put that texture on the screen? Three ways it draws a page: lying flat underneath, as a flat
  // sheet on top (both copy texels one to one), and as a lifted sheet (filtered).
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  results.gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).slice(0, 200) : null;
  try {
    const renderer = createSheetRenderer(gl), layer = { texture: page.texture, rect: page.rect };
    const base = { sheet: { x: 0, y: 0, width: canvas.width, height: canvas.height }, perspective: 1, paper: [0.98, 0.96, 0.9] as [number, number, number] };
    const mesh = (z: number) => ({ cols: 2, rows: 2, positions: new Float32Array([0, 0, z, SHEET.width, 0, z, 0, SHEET.height, z, SHEET.width, SHEET.height, z]) });
    const drawn: Record<string, unknown> = {};
    renderer.draw({ ...base, under: layer, top: null }); drawn.under = describeCanvas(gl);
    renderer.draw({ ...base, under: null, top: { layer, mesh: mesh(0), sheetSize: SHEET } }); drawn.flat = describeCanvas(gl);
    renderer.draw({ ...base, under: null, top: { layer, mesh: mesh(2), sheetSize: SHEET } }); drawn.lifted = describeCanvas(gl);
    renderer.draw({ ...base, under: layer, top: null }); // leave the page on the canvas, to look at
    results.drawn = drawn;
  } catch (e) { results.drawn = { error: e instanceof Error ? e.message.slice(0, 300) : String(e) }; }
  // The same page through the other way of capturing (ordinary HTML outside the canvas), to compare the two.
  if (hic) {
    const other = capturer.add(ref, { index: 1, sheet: SHEET });
    const done = await Promise.race([other.ready.then(() => 'ready'), new Promise<string>(r => setTimeout(() => r('timeout'), 10000))]);
    results.fallback = done === 'ready' && other.texture ? { backend: other.backend, size: { ...other.size }, pixels: describe(textureToCanvas(gl, other.texture, other.size)) } : { backend: other.backend, error: done === 'timeout' ? 'timeout' : 'no texture' };
  }
} catch (e) {
  results.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

$('#log').textContent = JSON.stringify(report, null, 1);
const status = $('[data-ui=status]');
try { await store.saveCheck(report); status.textContent = 'saved'; }
catch (e) { status.textContent = `not saved: ${(e as Error).message}`; }
(window as unknown as { __check: CheckReport }).__check = report;
document.title = 'done';
