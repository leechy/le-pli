import type { Rect, Size } from '../capture/types';
import type { PaperModel } from '../paper/model';
import { BLUR_FRAGMENT, FILL_FRAGMENT, FRAGMENT, QUAD_VERTEX, SHADE_FRAGMENT, VERTEX } from './shaders';

/** A captured page: its texture (row 0 is the top) and where the content lies on the sheet, in fractions. */
/** `gutter`: how dark it gets toward the spine, 0 (default) .. 1. */
/** … `cut`: the page is only as large as its content (`rect`): there is no paper round it. */
export interface Layer { texture: WebGLTexture; rect: Rect; gutter?: number; cut?: boolean }

export interface Scene {
  /** Where the flat sheet lies in the canvas, in device pixels (integers). */
  sheet: { x: number; y: number; width: number; height: number };
  /** 0 = orthographic; 1 = camera one sheet-height above the page. */
  perspective: number;
  /** Paper colour 0..1: shown outside a layer's rect and mixed into the back side. */
  paper: [number, number, number];
  /** The next page, lying flat. */
  under: Layer | null;
  /** A page lying flat left of the spine (an open book). */
  left?: Layer | null;
  /** The boards of a cover, lying flat under the pages on either side of the spine, larger than they are. */
  boards?: { left: Layer | null; right: Layer | null };
  /** The sheets that do not lie flat, from the farthest back to the one in front: each is drawn over those before it. */
  sheets?: Sheet[];
  /** How much of what is printed on a sheet shows through its back, 0 (opaque paper) .. 1. Default SHOW_THROUGH. */
  showThrough?: number;
  /** Light and shadow; any value left out takes its default (LOOK). */
  look?: Partial<Look>;
  /** Marks over the flat pages (the selection): rectangles in fractions of the page, colour 0..1 with alpha. */
  highlights?: Highlight[] | null;
}

/**
 * A sheet off the page: being turned, or standing on the other half of the book. Mesh positions are in `sheetSize` units.
 * `back`: the page printed on its back (otherwise the front shows through). `mirror`: the sheet lies left of the
 * spine and turns to the right; the mesh is the model's, mirrored about the spine.
 */
export interface Sheet { layer: Layer; mesh: PaperModel['mesh']; sheetSize: Size; back?: Layer | null; mirror?: boolean; /** One of several in the air: which is in front, their heights say. */ among?: boolean;
  /** A board (a sheet that never bends) this thick, in `sheetSize` units: off its resting place it has sides. */ thick?: number;
  /** Stands where it is, beside the page: the other half of the book, raised. */ still?: boolean }
export const SHOW_THROUGH = 0.2;

export interface Highlight { page: 'left' | 'under'; rects: { x: number; y: number; width: number; height: number }[]; color: [number, number, number, number] }

/** Light and shadow: a lamp of some size above the book. Lengths are in sheet units (the mesh's: CSS px for a book). */
export interface Look {
  /** Where the lamp stands off the spine's middle, per unit of its height, x and y: [0, 0] is straight above it. */
  light: [number, number];
  /** The lamp's height above the page. The closer it is, the more a rising sheet's shadow grows. */
  distance: number;
  /** The lamp's size: how fast the shadow's edge softens as the sheet rises (penumbra = size · h / (distance − h)). */
  size: number;
  /** Softness of the shadow's edge where the sheet touches the page. */
  blur: number;
  /** Darkness of the shadow right at the page, 0..1. */
  darkness: number;
  /** Darkness of the shadow of a sheet far above the page, 0..1: light gets in underneath. */
  far: number;
  /** Height over which the darkness goes from `darkness` toward `far`. */
  fade: number;
  /** The sheet casts its shadow as if lifted this much: a sheet pressed on the page still shows its edge. */
  lift: number;
  /** Depth of field: the eye is on the page, and what rises off it goes out of focus this fast (0: always sharp). */
  focus: number;
  /** Beyond the pages (above, below, beside the book) the shadow runs out over this length toward the spine and the canvas's edges. */
  soft: number;
  /** How much the sheets in the air shade themselves and each other, against the shadow on the pages (0: not at all). */
  self: number;
}
export const LOOK: Look = { light: [0.02, 0.08], distance: 900, size: 80, blur: 3, darkness: 0.4, far: 0.12, fade: 250, lift: 1, focus: 0.4, soft: 60, self: 1 };
/** One page with the other half raised: the page that stands there is a big sheet close by, and its shadow is all of the edge one sees. */
export const LOOK_RAISED: Partial<Look> = { size: 260, blur: 14, soft: 140 };

export interface SheetRenderer { draw(scene: Scene): void; dispose(): void }

const FLOATS = 8; // position 3, uv 2, normal 3
/** The shadow mask is this many times smaller than the canvas each way: a blurred shadow needs no fine detail. */
const MASK = 4;
/** Sheet units: how far the edge of a shadow on a sheet itself runs out, and how far above it paper has to be to cast one. */
const SELF_SOFT = 24, SELF_GAP = 8;
/** Sheet units: the shadow on a side of the spine is there in full once the sheet reaches this far onto that side. */
const CROSS = 40;

function compile(gl: WebGL2RenderingContext, type: GLenum, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source); gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`le-pli: shader failed to compile: ${gl.getShaderInfoLog(shader)}`);
  return shader;
}

/** Interleaved vertices for a grid: positions as given, uv from the grid, normals from neighbouring vertices. */
function vertices(positions: Float32Array, cols: number, rows: number, out: Float32Array): void {
  const at = (c: number, r: number): number => (Math.min(Math.max(r, 0), rows - 1) * cols + Math.min(Math.max(c, 0), cols - 1)) * 3;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = at(c, r), o = (r * cols + c) * FLOATS;
    const a = at(c - 1, r), b = at(c + 1, r), d = at(c, r - 1), e = at(c, r + 1);
    // Tangents along the grid's x and y; their cross product is (0, 0, 1) for a flat sheet.
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[e] - positions[d], vy = positions[e + 1] - positions[d + 1], vz = positions[e + 2] - positions[d + 2];
    out[o] = positions[i]; out[o + 1] = positions[i + 1]; out[o + 2] = positions[i + 2];
    out[o + 3] = c / (cols - 1); out[o + 4] = r / (rows - 1);
    out[o + 5] = uy * vz - uz * vy; out[o + 6] = uz * vx - ux * vz; out[o + 7] = ux * vy - uy * vx;
  }
}

/**
 * Takes a grid's vertices in to the part of the sheet between x0 and x1 across, y0 and y1 down (fractions): those beyond
 * move to the edge, along the sheet. So a leaf smaller than its sheet has edges as smooth as any, and casts its own shadow.
 */
function crop(data: Float32Array, cols: number, rows: number, { x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }): void {
  if (x0 <= 0 && x1 >= 1 && y0 <= 0 && y1 >= 1) return;
  const from = data.slice();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u = c / (cols - 1), v = r / (rows - 1), at = Math.max(x0, Math.min(x1, u)), down = Math.max(y0, Math.min(y1, v));
    if (at === u && down === v) continue;
    const cx = Math.min(cols - 2, Math.floor(at * (cols - 1))), ry = Math.min(rows - 2, Math.floor(down * (rows - 1))), s = at * (cols - 1) - cx, t = down * (rows - 1) - ry;
    const a = (ry * cols + cx) * FLOATS, b = a + FLOATS, d = a + cols * FLOATS, e = d + FLOATS, o = (r * cols + c) * FLOATS;
    for (let k = 0; k < FLOATS; k++) data[o + k] = (from[a + k] * (1 - s) + from[b + k] * s) * (1 - t) + (from[d + k] * (1 - s) + from[e + k] * s) * t;
  }
}

function indices(cols: number, rows: number): Uint16Array {
  const out = new Uint16Array((cols - 1) * (rows - 1) * 6); let n = 0;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const i = r * cols + c;
    out[n++] = i; out[n++] = i + 1; out[n++] = i + cols; out[n++] = i + 1; out[n++] = i + cols + 1; out[n++] = i + cols;
  }
  return out;
}

/** Whether the mesh is the flat sheet in its place: no shadow then, the sheet is simply the page. */
function restsFlat(mesh: PaperModel['mesh'], size: Size): boolean {
  const { cols, rows, positions: p } = mesh;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    if (p[i + 2] !== 0 || Math.abs(p[i] - (c * size.width) / (cols - 1)) > 0.01 || Math.abs(p[i + 1] - (r * size.height) / (rows - 1)) > 0.01) return false;
  }
  return true;
}

/** Whether some of the sheet lies over the rest of it as the lamp sees it (at x, y, z over the sheet, in its units): one part shows its front there, the other its back. */
function folded(mesh: PaperModel['mesh'], lamp: { x: number; y: number; z: number }): boolean {
  const { cols, rows, positions: p } = mesh;
  const x = (i: number): number => lamp.x + ((p[i] - lamp.x) * lamp.z) / Math.max(lamp.z - p[i + 2], lamp.z * 0.1), y = (i: number): number => lamp.y + ((p[i + 1] - lamp.y) * lamp.z) / Math.max(lamp.z - p[i + 2], lamp.z * 0.1);
  let front = false, back = false;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = (r * cols + c) * 3, b = a + 3, d = a + cols * 3, x0 = x(a), y0 = y(a);
    if ((x(b) - x0) * (y(d) - y0) - (y(b) - y0) * (x(d) - x0) < 0) back = true; else front = true;
    if (front && back) return true;
  }
  return false;
}

/** Which way a board's front looks, from its mesh: it is flat, and turned about the spine. */
function facing({ cols, positions: p }: PaperModel['mesh']): { x: number; z: number } {
  const i = (cols - 1) * 3, r = Math.hypot(p[i], p[i + 2]) || 1; return { x: -p[i + 2] / r, z: p[i] / r };
}
/** The mesh moved by `by` the way its front looks. Nothing goes down through the pages: by the spine it stays on them. */
function moved({ positions: p }: PaperModel['mesh'], n: { x: number; z: number }, by: number): Float32Array {
  const out = p.slice(); for (let i = 0; i < out.length; i += 3) { out[i] += n.x * by; out[i + 2] = Math.max(0, out[i + 2] + n.z * by); } return out;
}
/**
 * The sides of a board between its two faces: along the top, down the free edge, back along the bottom; two rows of
 * vertices, one on either face. They have the colour the cover has at its edge there, as if its cloth went round.
 */
function sides(mesh: PaperModel['mesh'], n: { x: number; z: number }, front: Float32Array, back: Float32Array, out: Float32Array): void {
  const { cols, rows } = mesh, EDGE = 0.006; let o = 0;
  for (const face of [front, back]) {
    const put = (c: number, r: number, nx: number, ny: number, nz: number): void => {
      const i = (r * cols + c) * 3;
      out.set([face[i], face[i + 1], face[i + 2], Math.min(1 - EDGE, Math.max(EDGE, c / (cols - 1))), Math.min(1 - EDGE, Math.max(EDGE, r / (rows - 1))), nx, ny, nz], o); o += FLOATS;
    };
    for (let c = 0; c < cols; c++) put(c, 0, 0, -1, 0);
    for (let r = 0; r < rows; r++) put(cols - 1, r, n.z, 0, -n.x);
    for (let c = cols - 1; c >= 0; c--) put(c, rows - 1, 0, 1, 0);
  }
}

interface Grid { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; elements: WebGLBuffer; data: Float32Array; count: number; cols: number; rows: number }

export function createSheetRenderer(gl: WebGL2RenderingContext): SheetRenderer {
  const program = gl.createProgram()!, vs = compile(gl, gl.VERTEX_SHADER, VERTEX), fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`le-pli: program failed to link: ${gl.getProgramInfoLog(program)}`);
  const u = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const uniforms = { viewport: u('uViewport'), sheet: u('uSheet'), scale: u('uScale'), perspective: u('uPerspective'), shadow: u('uShadow'),
    texture: u('uTexture'), rect: u('uRect'), paper: u('uPaper'), twoSided: u('uTwoSided'), exact: u('uExact'),
    mirror: u('uMirror'), hasBack: u('uHasBack'), back: u('uBack'), backRect: u('uBackRect'),
    lamp: u('uLamp'), lift: u('uLift'), shade: u('uShade'), size: u('uSize'), focus: u('uFocus'), show: u('uShow'), gutter: u('uGutter'), leftFlat: u('uLeftFlat'), self: u('uSelf'), above: u('uAbove'), coarse: u('uCoarse'), fade: u('uFade') };
  const grids: Grid[] = [];

  // The shadow: drawn into a small mask, blurred there, then laid over the pages.
  const quadVs = compile(gl, gl.VERTEX_SHADER, QUAD_VERTEX), blurFs = compile(gl, gl.FRAGMENT_SHADER, BLUR_FRAGMENT), shadeFs = compile(gl, gl.FRAGMENT_SHADER, SHADE_FRAGMENT);
  const link = (fs: WebGLShader): WebGLProgram => {
    const p = gl.createProgram()!; gl.attachShader(p, quadVs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`le-pli: program failed to link: ${gl.getProgramInfoLog(p)}`);
    return p;
  };
  const fillFs = compile(gl, gl.FRAGMENT_SHADER, FILL_FRAGMENT);
  const blurProgram = link(blurFs), shadeProgram = link(shadeFs), fillProgram = link(fillFs), fillColor = gl.getUniformLocation(fillProgram, 'uColor');
  const blurUniforms = { source: gl.getUniformLocation(blurProgram, 'uSource'), step: gl.getUniformLocation(blurProgram, 'uStep'), sigma: gl.getUniformLocation(blurProgram, 'uSigma') };
  const shadeSource = gl.getUniformLocation(shadeProgram, 'uSource'), shadeClip = gl.getUniformLocation(shadeProgram, 'uClip'), shadeBeyond = gl.getUniformLocation(shadeProgram, 'uBeyond'), shadeSoft = gl.getUniformLocation(shadeProgram, 'uSoft'), shadePage = gl.getUniformLocation(shadeProgram, 'uPage');
  const quad = gl.createVertexArray()!; // no attributes: the quad's corners come from gl_VertexID
  interface Target { texture: WebGLTexture; buffer: WebGLFramebuffer }
  let masks: [Target, Target, Target] | null = null, maskSize = { width: 0, height: 0 };
  /** `coarse`: read from coarser copies as well, made anew after it is drawn. Without them it would read as empty: then it must not ask for them. */
  function target(width: number, height: number, coarse = true): Target {
    const texture = gl.createTexture()!, buffer = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, coarse ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer };
  }
  function freeMasks(): void { if (masks) for (const m of masks) { gl.deleteTexture(m.texture); gl.deleteFramebuffer(m.buffer); } masks = null; }
  function ensureMasks(width: number, height: number): [Target, Target, Target] {
    if (!masks || maskSize.width !== width || maskSize.height !== height) { freeMasks(); masks = [target(width, height, false), target(width, height), target(width, height)]; maskSize = { width, height }; }
    return masks;
  }

  /** Call with no vertex array bound, or the element buffer would be attached to the caller's. */
  function makeGrid(cols: number, rows: number): Grid {
    const vao = gl.createVertexArray()!, buffer = gl.createBuffer()!, elements = gl.createBuffer()!, index = indices(cols, rows);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    const stride = FLOATS * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 20);
    const grid = { vao, buffer, elements, data: new Float32Array(cols * rows * FLOATS), count: index.length, cols, rows };
    grids.push(grid);
    return grid;
  }
  function fill(grid: Grid, positions: Float32Array, part?: Parameters<typeof crop>[3]): void {
    vertices(positions, grid.cols, grid.rows, grid.data); if (part) crop(grid.data, grid.cols, grid.rows, part);
    gl.bindVertexArray(grid.vao); gl.bindBuffer(gl.ARRAY_BUFFER, grid.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, grid.data, gl.DYNAMIC_DRAW);
  }

  let flat: Grid | undefined;      // 2×2: the page underneath
  let meshes: Grid[] = [];         // one for each sheet, in their order
  const solids: { back: Grid; sides: Grid }[] = []; // … and for those that are boards, what makes them solid

  function draw(scene: Scene): void {
    if (gl.isContextLost()) return; // nothing can be drawn (or queried) until the context is restored
    // Everything the renderer touches is put back afterwards: the canvas belongs to the host as well.
    const saved = {
      program: gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null,
      buffer: gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null, unit: gl.getParameter(gl.ACTIVE_TEXTURE) as GLenum,
      viewport: gl.getParameter(gl.VIEWPORT) as Int32Array, frontFace: gl.getParameter(gl.FRONT_FACE) as GLenum, depthMask: gl.getParameter(gl.DEPTH_WRITEMASK) as boolean,
      cull: gl.isEnabled(gl.CULL_FACE), depth: gl.isEnabled(gl.DEPTH_TEST), blend: gl.isEnabled(gl.BLEND),
      scissor: gl.isEnabled(gl.SCISSOR_TEST), scissorBox: gl.getParameter(gl.SCISSOR_BOX) as Int32Array,
      blendFunc: [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map(p => gl.getParameter(p) as GLenum),
      clear: gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array,
      framebuffer: gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null,
      equation: [gl.getParameter(gl.BLEND_EQUATION_RGB) as GLenum, gl.getParameter(gl.BLEND_EQUATION_ALPHA) as GLenum],
    };
    gl.activeTexture(gl.TEXTURE2);
    const texture2 = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    gl.activeTexture(gl.TEXTURE1);
    const texture1 = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    gl.activeTexture(gl.TEXTURE0);
    const texture0 = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    gl.bindVertexArray(null);

    const { sheet: s } = scene, canvas = gl.canvas;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.disable(gl.CULL_FACE); gl.frontFace(gl.CW);
    gl.uniform2f(uniforms.viewport, canvas.width, canvas.height);
    gl.uniform4f(uniforms.sheet, s.x, s.y, s.width, s.height);
    gl.uniform3f(uniforms.paper, scene.paper[0], scene.paper[1], scene.paper[2]);
    gl.uniform1i(uniforms.texture, 0); gl.uniform1i(uniforms.back, 1); gl.uniform1i(uniforms.above, 2); gl.uniform4f(uniforms.self, 0, 0, 0, 0);
    gl.uniform1i(uniforms.mirror, 0); gl.uniform1i(uniforms.hasBack, 0); gl.uniform1f(uniforms.focus, 0);
    const useLayer = (layer: Layer): void => {
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      gl.uniform4f(uniforms.rect, layer.rect.x, layer.rect.y, layer.rect.width, layer.rect.height);
    };

    gl.uniform1i(uniforms.leftFlat, 0);
    const drawFlat = (layer: Layer, x: number): void => {
      flat ??= makeGrid(2, 2);
      const { x: rx, y: ry, width: rw, height: rh } = layer.rect;
      fill(flat, new Float32Array([0, 0, 0, s.width, 0, 0, 0, s.height, 0, s.width, s.height, 0]), layer.cut ? { x0: rx, x1: rx + rw, y0: ry, y1: ry + rh } : undefined);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.uniform4f(uniforms.sheet, x, s.y, s.width, s.height);
      gl.uniform1f(uniforms.scale, 1); gl.uniform1f(uniforms.perspective, 0); gl.uniform1i(uniforms.shadow, 0); gl.uniform1i(uniforms.twoSided, 0);
      gl.uniform1i(uniforms.exact, 1);
      gl.uniform2f(uniforms.gutter, layer.gutter ?? 0, 0); gl.uniform1i(uniforms.leftFlat, x < s.x ? 1 : 0);
      useLayer(layer);
      gl.drawElements(gl.TRIANGLES, flat.count, gl.UNSIGNED_SHORT, 0);
      gl.uniform4f(uniforms.sheet, s.x, s.y, s.width, s.height);
    };
    if (scene.boards?.left) drawFlat(scene.boards.left, s.x - s.width);
    if (scene.boards?.right) drawFlat(scene.boards.right, s.x);
    if (scene.left) drawFlat(scene.left, s.x - s.width);
    if (scene.under) drawFlat(scene.under, s.x);
    if (scene.highlights?.length) {
      // The selection, over the flat pages: each rectangle through a scissor, blended.
      gl.useProgram(fillProgram); gl.bindVertexArray(quad); gl.enable(gl.BLEND); gl.enable(gl.SCISSOR_TEST);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const h of scene.highlights) {
        if (h.page === 'left' ? !scene.left : !scene.under) continue;
        const ox = h.page === 'left' ? s.x - s.width : s.x;
        gl.uniform4f(fillColor, h.color[0], h.color[1], h.color[2], h.color[3]);
        for (const r of h.rects) {
          const x0 = Math.round(ox + r.x * s.width), x1 = Math.round(ox + (r.x + r.width) * s.width);
          const y0 = Math.round(s.y + r.y * s.height), y1 = Math.round(s.y + (r.y + r.height) * s.height);
          if (x1 <= x0 || y1 <= y0) continue;
          gl.scissor(x0, canvas.height - y1, x1 - x0, y1 - y0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      }
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.useProgram(program); gl.bindVertexArray(null);
    }

    const sheets = scene.sheets ?? [];
    if (sheets.length) {
      const look = { ...LOOK, ...scene.look }, unit = (v: number): number => Math.max(0, Math.min(1, v));
      const fitted = (has: Grid | undefined, cols: number, rows: number): Grid => {
        if (has && has.cols === cols && has.rows === rows) return has;
        if (has) { gl.deleteVertexArray(has.vao); gl.deleteBuffer(has.buffer); gl.deleteBuffer(has.elements); grids.splice(grids.indexOf(has), 1); }
        gl.bindVertexArray(null); return makeGrid(cols, rows);
      };
      const lifted = sheets.map(({ mesh, sheetSize }) => !restsFlat(mesh, sheetSize)), solid = (n: number): boolean => !!sheets[n].thick && lifted[n];
      sheets.forEach(({ mesh, layer, thick }, n) => {
        meshes[n] = fitted(meshes[n], mesh.cols, mesh.rows);
        if (solid(n)) {
          // The face that is up when it lies, on either side, is where the mesh is; the other a thickness behind. On the
          // way over the one gives place to the other, so that nothing jumps at either end; past upright it is done, and a
          // board that stands beside the page (one page, the other half raised) does not reach over it.
          const look = facing(mesh), ahead = thick! * Math.min(1, 1 - look.z), front = moved(mesh, look, ahead), back = moved(mesh, look, ahead - thick!);
          const s = solids[n] = { back: fitted(solids[n]?.back, mesh.cols, mesh.rows), sides: fitted(solids[n]?.sides, 2 * mesh.cols + mesh.rows, 2) };
          fill(meshes[n], front); fill(s.back, back);
          sides(mesh, look, front, back, s.sides.data);
          gl.bindVertexArray(s.sides.vao); gl.bindBuffer(gl.ARRAY_BUFFER, s.sides.buffer); gl.bufferData(gl.ARRAY_BUFFER, s.sides.data, gl.DYNAMIC_DRAW);
          return;
        }
        // (Across, a sheet runs from the spine, whichever side it is on.)
        fill(meshes[n], mesh.positions, layer.cut ? { x0: 0, x1: layer.rect.width, y0: layer.rect.y, y1: layer.rect.y + layer.rect.height } : undefined);
      });
      gl.uniform1f(uniforms.focus, Math.max(0, look.focus)); gl.uniform1f(uniforms.show, unit(scene.showThrough ?? SHOW_THROUGH));
      const place = ({ sheetSize, mirror }: Sheet, n: number): void => {
        gl.bindVertexArray(meshes[n].vao);
        gl.uniform1f(uniforms.scale, s.width / sheetSize.width); gl.uniform2f(uniforms.size, sheetSize.width, sheetSize.height);
        // Mirroring turns the winding round: the face that looks up at rest stays "front".
        gl.frontFace(mirror ? gl.CCW : gl.CW); gl.uniform1i(uniforms.mirror, mirror ? 1 : 0);
      };

      if (lifted.includes(true)) {
        // The sheets' shadow, only of those off their resting place (a sheet at rest is the page itself).
        const scale = s.width / sheets[0].sheetSize.width;
        const w = Math.max(1, Math.ceil(canvas.width / MASK)), h = Math.max(1, Math.ceil(canvas.height / MASK));
        const [a, b, raw] = ensureMasks(w, h);
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        // 1. The mask: what each point of the sheets casts; where layers overlap the darkest wins (opaque paper).
        gl.bindFramebuffer(gl.FRAMEBUFFER, raw.buffer); gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform1f(uniforms.perspective, 0); gl.uniform1i(uniforms.shadow, 1);
        // The lamp above the middle of the spine (device px from the sheet's corner), moved off it by `light`.
        const distance = Math.max(50, look.distance);
        gl.uniform3f(uniforms.lamp, -look.light[0] * distance * scale, s.height / 2 - look.light[1] * distance * scale, distance * scale);
        gl.uniform1f(uniforms.lift, look.lift);
        gl.uniform4f(uniforms.shade, unit(look.darkness), unit(look.far), Math.max(0.001, look.fade), distance);
        // How far do the sheets reach on either side of the spine? (Model x is away from it on a sheet's own side.)
        // A side they have nothing on gets no shadow; the shadow comes and goes there over the first CROSS units.
        // With the other half standing beside the page (`still`) its shadow is there all the time: a page only just lifted
        // brings none of it across the spine, above and below the book it comes as the page rises.
        let left = 0, right = 0, risen = 0, over = 0; const still = sheets.some(one => one.still);
        sheets.forEach((one, n) => {
          if (!lifted[n]) return;
          place(one, n); gl.drawElements(gl.TRIANGLES, meshes[n].count, gl.UNSIGNED_SHORT, 0);
          const p = one.mesh.positions, sign = one.mirror ? -1 : 1;
          for (let i = 0; i < p.length; i += 3) { right = Math.max(right, p[i] * sign); left = Math.max(left, -p[i] * sign); if (!one.still) { risen = Math.max(risen, Math.min(p[i] * sign, p[i + 2])); over = Math.max(over, -p[i] * sign); } }
        });
        gl.bindTexture(gl.TEXTURE_2D, raw.texture); gl.generateMipmap(gl.TEXTURE_2D); // coarse copies for wide blurs
        // 2. Blurred across, then down, as wide as the height of what casts it asks (in mask texels).
        gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
        gl.useProgram(blurProgram); gl.bindVertexArray(quad); gl.uniform1i(blurUniforms.source, 0);
        const base = (Math.max(0, look.blur) * scale) / MASK, size = (Math.max(0, look.size) * scale) / MASK;
        // Taps cover three of the widest blur (a sheet half way up to the lamp), at least a texel apart.
        const spacing = Math.max(1, (3 * (base + size)) / 6);
        gl.uniform2f(blurUniforms.sigma, base, size);
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.buffer); gl.bindTexture(gl.TEXTURE_2D, raw.texture);
        gl.uniform2f(blurUniforms.step, spacing / w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindTexture(gl.TEXTURE_2D, b.texture); gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindFramebuffer(gl.FRAMEBUFFER, a.buffer);
        gl.uniform2f(blurUniforms.step, 0, spacing / h); gl.drawArrays(gl.TRIANGLES, 0, 3);
        // 3. Laid over the pages.
        gl.bindFramebuffer(gl.FRAMEBUFFER, saved.framebuffer); gl.viewport(0, 0, canvas.width, canvas.height);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(shadeProgram); gl.uniform1i(shadeSource, 0); gl.bindTexture(gl.TEXTURE_2D, a.texture);
        gl.uniform3f(shadeClip, s.x / canvas.width, unit(left / CROSS), unit(right / CROSS));
        gl.uniform2f(shadeBeyond, unit(left / CROSS), unit((still ? Math.min(right, risen) : right) / CROSS));
        const run = Math.max(1, look.soft * scale);
        gl.uniform3f(shadeSoft, run / canvas.width, Math.min(0.5, run / canvas.width), Math.min(0.5, Math.min(run, s.y, canvas.height - s.y - s.height) / canvas.height));
        gl.uniform2f(shadePage, 1 - (s.y + s.height) / canvas.height, 1 - s.y / canvas.height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(program);
        // … and on the sheets themselves, from the mask as it was before the blur.
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, raw.texture); gl.activeTexture(gl.TEXTURE0);
        // It costs a look at every pixel in the air: only where something is above something.
        const moving = sheets.filter((one, n) => lifted[n] && !one.still), at = { x: -look.light[0] * distance, y: s.height / 2 / scale - look.light[1] * distance, z: distance };
        const shades = moving.length > 1 || (still && over > 0) || moving.some(one => folded(one.mesh, one.mirror ? { ...at, x: -at.x } : at));
        gl.uniform1f(uniforms.coarse, Math.max(0, Math.log2((SELF_SOFT * 0.35 * scale) / MASK))); gl.uniform1f(uniforms.fade, Math.max(0.001, look.fade) * scale);
        if (shades) gl.uniform4f(uniforms.self, unit(look.self), SELF_SOFT * scale, SELF_GAP * scale, still ? 0 : unit(Math.min(left, right) / CROSS));
      }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.uniform1f(uniforms.perspective, scene.perspective); gl.uniform1i(uniforms.shadow, 0); gl.uniform1i(uniforms.twoSided, 1);
      sheets.forEach((one, n) => {
        // Depth is for the folds of one sheet; between sheets the order is the caller's (two that lie on each other would flicker).
        if (n && !(one.among && sheets[n - 1].among)) gl.clear(gl.DEPTH_BUFFER_BIT);
        place(one, n);
        gl.uniform1i(uniforms.hasBack, one.back ? 1 : 0); gl.uniform1i(uniforms.leftFlat, 0);
        gl.uniform2f(uniforms.gutter, one.layer.gutter ?? 0, (one.back ?? one.layer).gutter ?? 0);
        if (one.back) {
          gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, one.back.texture); gl.activeTexture(gl.TEXTURE0);
          gl.uniform4f(uniforms.backRect, one.back.rect.x, one.back.rect.y, one.back.rect.width, one.back.rect.height);
        }
        useLayer(one.layer);
        // A sheet that lies flat is copied texel for texel (right of the spine: the exact path counts pixels from it).
        gl.uniform1i(uniforms.exact, lifted[n] || one.mirror ? 0 : 1);
        gl.drawElements(gl.TRIANGLES, meshes[n].count, gl.UNSIGNED_SHORT, 0);
        if (solid(n)) {
          gl.bindVertexArray(solids[n].back.vao); gl.drawElements(gl.TRIANGLES, solids[n].back.count, gl.UNSIGNED_SHORT, 0);
          gl.uniform1i(uniforms.twoSided, 0); gl.uniform2f(uniforms.gutter, 0, 0);
          gl.bindVertexArray(solids[n].sides.vao); gl.drawElements(gl.TRIANGLES, solids[n].sides.count, gl.UNSIGNED_SHORT, 0);
          gl.uniform1i(uniforms.twoSided, 1);
        }
      });
    }

    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texture2);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texture1); gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture0);
    gl.activeTexture(saved.unit);
    gl.useProgram(saved.program); gl.bindVertexArray(saved.vao); gl.bindBuffer(gl.ARRAY_BUFFER, saved.buffer);
    gl.viewport(saved.viewport[0], saved.viewport[1], saved.viewport[2], saved.viewport[3]);
    gl.frontFace(saved.frontFace); gl.depthMask(saved.depthMask);
    gl.blendFuncSeparate(saved.blendFunc[0], saved.blendFunc[1], saved.blendFunc[2], saved.blendFunc[3]);
    gl.clearColor(saved.clear[0], saved.clear[1], saved.clear[2], saved.clear[3]);
    gl.blendEquationSeparate(saved.equation[0], saved.equation[1]);
    gl.scissor(saved.scissorBox[0], saved.scissorBox[1], saved.scissorBox[2], saved.scissorBox[3]);
    if (saved.scissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, saved.framebuffer);
    for (const [flag, on] of [[gl.CULL_FACE, saved.cull], [gl.DEPTH_TEST, saved.depth], [gl.BLEND, saved.blend]] as const) if (on) gl.enable(flag); else gl.disable(flag);
  }

  return {
    draw,
    dispose() {
      for (const g of grids) { gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.buffer); gl.deleteBuffer(g.elements); }
      grids.length = 0; flat = undefined; meshes = []; solids.length = 0;
      freeMasks(); gl.deleteVertexArray(quad);
      gl.deleteProgram(program); gl.deleteShader(vs); gl.deleteShader(fs);
      gl.deleteProgram(blurProgram); gl.deleteProgram(shadeProgram); gl.deleteProgram(fillProgram); gl.deleteShader(fillFs); gl.deleteShader(quadVs); gl.deleteShader(blurFs); gl.deleteShader(shadeFs);
    },
  };
}
