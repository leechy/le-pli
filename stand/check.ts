// Does the capture module work in this browser? Captures one book page, shows its texture next to the live page
// and saves a report, so that a phone can be checked just by opening this page.
import { createCapturer } from '../src/capture';
import { supportsHtmlInCanvas } from '../src/capture/html-in-canvas';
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

try {
  makePage($('#ref'));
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
  const page = createCapturer({ canvas, gl }).add(el, { index: 0, sheet: SHEET });
  const state = await Promise.race([page.ready.then(() => 'ready'), new Promise<string>(r => setTimeout(() => r('timeout'), 10000))]);
  results.readyMs = Math.round(performance.now() - started);
  results.backend = page.backend; results.size = { ...page.size }; results.rect = { ...page.rect };
  if (state === 'timeout') throw new Error('capture did not become ready within 10 s');
  if (!page.texture) throw new Error('capture finished without a texture');
  const shot = textureToCanvas(gl, page.texture, page.size); shot.id = 'shot';
  $('#out').append(shot);
} catch (e) {
  results.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

$('#log').textContent = JSON.stringify(report, null, 1);
const status = $('[data-ui=status]');
try { await store.saveCheck(report); status.textContent = 'saved'; }
catch (e) { status.textContent = `not saved: ${(e as Error).message}`; }
(window as unknown as { __check: CheckReport }).__check = report;
document.title = 'done';
