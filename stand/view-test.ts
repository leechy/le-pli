// A bare book on a canvas for tests/view: six solid-coloured pages, createBook + createView, spread display.
import { canCaptureInCanvas, createBook, createView, layoutBook, parseRoom } from 'le-pli/core';

const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
const host = document.getElementById('host')!, canvas = host.querySelector('canvas')!;
const inCanvas = canCaptureInCanvas(canvas);
const layer = inCanvas ? canvas : document.getElementById('layer')!;
const pages = COLORS.map(c => { const p = document.createElement('div'); p.className = 'p'; p.style.background = c; layer.append(p); return p; });

const book = createBook({ papers: COLORS.map(() => undefined) });
const view = createView({ canvas, book }); view.centred = false; // (the tests count from the spine)
const l = layoutBook({ width: 800, height: 600 }, { display: 'spread', aspect: 0.75, room: parseRoom(100) });
book.setPageSize(l.page);
view.resize({ width: 800, height: 600, dpr: devicePixelRatio, spine: l.spine, page: l.page });
view.setPages(pages);
view.attach(host);
await view.ready;
view.draw();

/** The colour drawn at a CSS-pixel point of the canvas, as #rrggbb (the canvas is drawn again first). */
function pixel(x: number, y: number): string {
  view.draw();
  const gl = canvas.getContext('webgl2')!, px = new Uint8Array(4), dpr = devicePixelRatio;
  gl.readPixels(Math.round(x * dpr), canvas.height - 1 - Math.round(y * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px[3] === 0 ? 'none' : '#' + [px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('');
}
Object.assign(window, { viewTest: { book, view, pixel, spine: l.spine, page: l.page, inCanvas } });
document.title = 'ready';
