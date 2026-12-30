/// <reference types="vite/client" />
// Test bench for the sheet renderer: two captured pages, a hand-made mesh, one frame back as a PNG.
import { createCapturer } from '../../packages/le-pli/src/capture';
import { flatGrid } from '../../packages/le-pli/src/paper';
import { createSheetRenderer, type Scene } from '../../packages/le-pli/src/render/sheet-renderer';
import rawFragment from '../../lab/fixture/page.frag.html?raw';

const fragment = rawFragment.replace('pic.svg', '/lab/fixture/pic.svg');
const refHost = document.getElementById('ref')!, stage = document.getElementById('stage')!;
const SHEET = { width: 600, height: 800 }, CANVAS = { width: 800, height: 1000 }, ORIGIN = { x: 100, y: 100 };
const COLS = 41, ROWS = 57;
export const PAPER: [number, number, number] = [0.98, 0.96, 0.92];

function makePage(host: Element, heading?: string): HTMLElement {
  const t = document.createElement('div'); t.innerHTML = fragment;
  const el = t.firstElementChild as HTMLElement;
  if (heading) el.querySelector('h1')!.textContent = heading;
  host.append(el); return el;
}
makePage(refHost).id = 'ref1'; makePage(refHost, 'Chapitre quatre').id = 'ref2';
await document.fonts.ready;
await Promise.all([...document.images].map(i => i.decode().catch(() => {})));

customElements.define('x-book', class extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = `<canvas style="width:${CANVAS.width}px;height:${CANVAS.height}px;display:block"><slot></slot></canvas>`; }
});

export interface FrameOptions {
  mode: 'outside' | 'slot';
  perspective?: number;
  /** Right half of the sheet rises linearly to this height (px) at the right edge. */
  lift?: number;
  /** Right half folded over onto the left half, lying this high (px) above it. */
  fold?: number;
  /** … folded along this line instead (px from the spine, default 300): beyond the middle, some of the sheet's front shows beside the flap. */
  foldAt?: number;
  /** Highlights over the flat page underneath (rects in fractions of the page). */
  highlights?: Scene['highlights'];
  showThrough?: number;
  /** Light, shadow and focus over the defaults. */
  look?: Scene['look'];
  /** The whole sheet pressed flat on the page but moved this far along x (px). */
  shift?: number;
  /** Leave unusual GL state set before drawing and report whether draw() restored it. */
  checkState?: boolean;
}

function mesh(o: FrameOptions): Float32Array {
  const p = new Float32Array(COLS * ROWS * 3); flatGrid(p, COLS, ROWS, SHEET);
  for (let i = 0; i < p.length; i += 3) {
    if (o.shift) { p[i] += o.shift; continue; }
    const x = p[i], at = o.foldAt ?? 300;
    if (x <= at) continue;
    if (o.fold !== undefined) { p[i] = 2 * at - x; p[i + 2] = o.fold; }
    else if (o.lift) p[i + 2] = (o.lift * (x - 300)) / 300;
  }
  return p;
}

const render = {
  /** Draws one scene and returns the sheet's region of the frame as a PNG data URL. */
  async frame(o: FrameOptions): Promise<{ png: string; stateRestored: boolean | null }> {
    stage.replaceChildren();
    let canvas: HTMLCanvasElement, host: Element;
    if (o.mode === 'slot') {
      const book = document.createElement('x-book'); stage.append(book);
      canvas = book.shadowRoot!.querySelector('canvas')!; host = book;
    } else {
      canvas = document.createElement('canvas'); canvas.style.cssText = `width:${CANVAS.width}px;height:${CANVAS.height}px;display:block`;
      stage.append(canvas); host = document.createElement('div'); stage.append(host);
    }
    const dpr = devicePixelRatio;
    canvas.width = CANVAS.width * dpr; canvas.height = CANVAS.height * dpr;
    const top = makePage(host), under = makePage(host, 'Chapitre quatre');
    await Promise.all([...host.querySelectorAll('img')].map(i => (i.complete ? undefined : new Promise(r => { i.onload = i.onerror = r; }))));
    const gl = canvas.getContext('webgl2')!;
    const capturer = createCapturer({ canvas, gl });
    const a = capturer.add(top, { index: 0, sheet: SHEET }), b = capturer.add(under, { index: 1, sheet: SHEET });
    await Promise.all([a.ready, b.ready]);

    const renderer = createSheetRenderer(gl);
    const scene: Scene = {
      sheet: { x: ORIGIN.x * dpr, y: ORIGIN.y * dpr, width: SHEET.width * dpr, height: SHEET.height * dpr },
      perspective: o.perspective ?? 0.4, paper: PAPER, look: o.look, highlights: o.highlights,
      under: { texture: b.texture!, rect: b.rect },
      showThrough: o.showThrough,
      sheets: [{ layer: { texture: a.texture!, rect: a.rect }, mesh: { cols: COLS, rows: ROWS, positions: mesh(o) }, sheetSize: SHEET }],
    };

    let stateRestored: boolean | null = null;
    if (o.checkState) {
      const program = gl.createProgram(), vao = gl.createVertexArray(), buffer = gl.createBuffer(), texture = gl.createTexture();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.viewport(1, 2, 3, 4); gl.enable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.frontFace(gl.CCW); gl.depthMask(false);
      const read = () => JSON.stringify([
        gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao, gl.getParameter(gl.ARRAY_BUFFER_BINDING) === buffer, gl.getParameter(gl.ACTIVE_TEXTURE),
        gl.getParameter(gl.TEXTURE_BINDING_2D) === texture, [...gl.getParameter(gl.VIEWPORT)], gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.DEPTH_TEST),
        gl.isEnabled(gl.BLEND), gl.getParameter(gl.FRONT_FACE), gl.getParameter(gl.DEPTH_WRITEMASK), gl.getParameter(gl.CURRENT_PROGRAM) === null,
      ]);
      const before = read(); void program;
      renderer.draw(scene);
      stateRestored = read() === before;
    } else renderer.draw(scene);

    // Read the sheet's region back in the same task as the draw (the drawing buffer is not preserved). GL rows go bottom-up.
    const { x, y, width, height } = scene.sheet, px = new Uint8ClampedArray(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(x, canvas.height - y - height, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out = document.createElement('canvas'); out.width = width; out.height = height;
    const flipped = new Uint8ClampedArray(px.length);
    for (let r = 0; r < height; r++) flipped.set(px.subarray(r * width * 4, (r + 1) * width * 4), (height - 1 - r) * width * 4);
    out.getContext('2d')!.putImageData(new ImageData(flipped, width, height), 0, 0);
    renderer.dispose(); capturer.dispose();
    return { png: out.toDataURL(), stateRestored };
  },
};
declare global { interface Window { render: typeof render } }
window.render = render;
document.title = 'ready';
