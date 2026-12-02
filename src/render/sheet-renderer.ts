import type { Rect, Size } from '../capture/types';
import type { PaperModel } from '../paper/model';
import { FRAGMENT, VERTEX } from './shaders';

/** A captured page: its texture (row 0 is the top) and where the content lies on the sheet, in fractions. */
export interface Layer { texture: WebGLTexture; rect: Rect }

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
  /**
   * The sheet being turned. Mesh positions are in `sheetSize` units.
   * `back`: the page printed on its back (otherwise the front shows through). `mirror`: the sheet lies left of the
   * spine and turns to the right; the mesh is the model's, mirrored about the spine.
   */
  top: { layer: Layer; mesh: PaperModel['mesh']; sheetSize: Size; back?: Layer | null; mirror?: boolean } | null;
}

export interface SheetRenderer { draw(scene: Scene): void; dispose(): void }

const FLOATS = 8; // position 3, uv 2, normal 3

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

function indices(cols: number, rows: number): Uint16Array {
  const out = new Uint16Array((cols - 1) * (rows - 1) * 6); let n = 0;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const i = r * cols + c;
    out[n++] = i; out[n++] = i + 1; out[n++] = i + cols; out[n++] = i + 1; out[n++] = i + cols + 1; out[n++] = i + cols;
  }
  return out;
}

interface Grid { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; elements: WebGLBuffer; data: Float32Array; count: number; cols: number; rows: number }

export function createSheetRenderer(gl: WebGL2RenderingContext): SheetRenderer {
  const program = gl.createProgram()!, vs = compile(gl, gl.VERTEX_SHADER, VERTEX), fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`le-pli: program failed to link: ${gl.getProgramInfoLog(program)}`);
  const u = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const uniforms = { viewport: u('uViewport'), sheet: u('uSheet'), scale: u('uScale'), perspective: u('uPerspective'), shadow: u('uShadow'),
    texture: u('uTexture'), rect: u('uRect'), paper: u('uPaper'), twoSided: u('uTwoSided'), exact: u('uExact'),
    mirror: u('uMirror'), hasBack: u('uHasBack'), back: u('uBack'), backRect: u('uBackRect') };
  const grids: Grid[] = [];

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
  function fill(grid: Grid, positions: Float32Array): void {
    vertices(positions, grid.cols, grid.rows, grid.data);
    gl.bindVertexArray(grid.vao); gl.bindBuffer(gl.ARRAY_BUFFER, grid.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, grid.data, gl.DYNAMIC_DRAW);
  }

  let flat: Grid | undefined;      // 2×2: the page underneath
  let sheet: Grid | undefined;     // the model's mesh

  function draw(scene: Scene): void {
    if (gl.isContextLost()) return; // nothing can be drawn (or queried) until the context is restored
    // Everything the renderer touches is put back afterwards: the canvas belongs to the host as well.
    const saved = {
      program: gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null,
      buffer: gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null, unit: gl.getParameter(gl.ACTIVE_TEXTURE) as GLenum,
      viewport: gl.getParameter(gl.VIEWPORT) as Int32Array, frontFace: gl.getParameter(gl.FRONT_FACE) as GLenum, depthMask: gl.getParameter(gl.DEPTH_WRITEMASK) as boolean,
      cull: gl.isEnabled(gl.CULL_FACE), depth: gl.isEnabled(gl.DEPTH_TEST), blend: gl.isEnabled(gl.BLEND),
      blendFunc: [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map(p => gl.getParameter(p) as GLenum),
      clear: gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array,
    };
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
    gl.uniform1i(uniforms.texture, 0); gl.uniform1i(uniforms.back, 1);
    gl.uniform1i(uniforms.mirror, 0); gl.uniform1i(uniforms.hasBack, 0);
    const useLayer = (layer: Layer): void => {
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      gl.uniform4f(uniforms.rect, layer.rect.x, layer.rect.y, layer.rect.width, layer.rect.height);
    };

    const drawFlat = (layer: Layer, x: number): void => {
      flat ??= makeGrid(2, 2);
      fill(flat, new Float32Array([0, 0, 0, s.width, 0, 0, 0, s.height, 0, s.width, s.height, 0]));
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.uniform4f(uniforms.sheet, x, s.y, s.width, s.height);
      gl.uniform1f(uniforms.scale, 1); gl.uniform1f(uniforms.perspective, 0); gl.uniform1i(uniforms.shadow, 0); gl.uniform1i(uniforms.twoSided, 0);
      gl.uniform1i(uniforms.exact, 1);
      useLayer(layer);
      gl.drawElements(gl.TRIANGLES, flat.count, gl.UNSIGNED_SHORT, 0);
      gl.uniform4f(uniforms.sheet, s.x, s.y, s.width, s.height);
    };
    if (scene.left) drawFlat(scene.left, s.x - s.width);
    if (scene.under) drawFlat(scene.under, s.x);

    if (scene.top) {
      const { mesh, layer, sheetSize, back } = scene.top, mirror = scene.top.mirror ?? false;
      if (!sheet || sheet.cols !== mesh.cols || sheet.rows !== mesh.rows) sheet = makeGrid(mesh.cols, mesh.rows);
      fill(sheet, mesh.positions);
      gl.uniform1f(uniforms.scale, s.width / sheetSize.width);
      // Mirroring turns the winding round: the face that looks up at rest stays "front".
      gl.frontFace(mirror ? gl.CCW : gl.CW);
      gl.uniform1i(uniforms.mirror, mirror ? 1 : 0);
      if (back) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, back.texture); gl.activeTexture(gl.TEXTURE0);
        gl.uniform4f(uniforms.backRect, back.rect.x, back.rect.y, back.rect.width, back.rect.height);
        gl.uniform1i(uniforms.hasBack, 1);
      }
      useLayer(layer);

      let lifted = false;
      for (let i = 2; i < mesh.positions.length; i += 3) if (mesh.positions[i] !== 0) { lifted = true; break; }
      if (lifted) {
        // Shadow of the lifted parts on the plane of the page; nothing at all is drawn for a flat sheet.
        gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(uniforms.perspective, 0); gl.uniform1i(uniforms.shadow, 1);
        gl.drawElements(gl.TRIANGLES, sheet.count, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.uniform1f(uniforms.perspective, scene.perspective); gl.uniform1i(uniforms.shadow, 0); gl.uniform1i(uniforms.twoSided, 1);
      // A sheet that lies flat is copied texel for texel (right of the spine: the exact path counts pixels from it).
      gl.uniform1i(uniforms.exact, lifted || mirror ? 0 : 1);
      gl.drawElements(gl.TRIANGLES, sheet.count, gl.UNSIGNED_SHORT, 0);
    }

    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texture1); gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture0);
    gl.activeTexture(saved.unit);
    gl.useProgram(saved.program); gl.bindVertexArray(saved.vao); gl.bindBuffer(gl.ARRAY_BUFFER, saved.buffer);
    gl.viewport(saved.viewport[0], saved.viewport[1], saved.viewport[2], saved.viewport[3]);
    gl.frontFace(saved.frontFace); gl.depthMask(saved.depthMask);
    gl.blendFuncSeparate(saved.blendFunc[0], saved.blendFunc[1], saved.blendFunc[2], saved.blendFunc[3]);
    gl.clearColor(saved.clear[0], saved.clear[1], saved.clear[2], saved.clear[3]);
    for (const [flag, on] of [[gl.CULL_FACE, saved.cull], [gl.DEPTH_TEST, saved.depth], [gl.BLEND, saved.blend]] as const) if (on) gl.enable(flag); else gl.disable(flag);
  }

  return {
    draw,
    dispose() {
      for (const g of grids) { gl.deleteVertexArray(g.vao); gl.deleteBuffer(g.buffer); gl.deleteBuffer(g.elements); }
      grids.length = 0; flat = sheet = undefined;
      gl.deleteProgram(program); gl.deleteShader(vs); gl.deleteShader(fs);
    },
  };
}
