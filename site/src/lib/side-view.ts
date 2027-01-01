// The side view: the turning sheet as the paper model has it, seen from the bottom edge of the page. The pages lie
// on the line, the spine is the tick in its middle, the sheet is the thick line and the finger the circle.

/** As <le-pli>.section gives it. */
export interface Seen {
  section: { points: Float32Array; finger: { x: number; z: number; radius: number } | null };
  mirror: boolean;
  pageWidth: number;
}

/**
 * `true`: the canvas is as wide as the open book and a page is as wide here as it is there, so that what is drawn
 * stands exactly over what it shows. Otherwise the picture is made to fit the canvas, whatever its size.
 * Answers the scale it drew at: canvas pixels (CSS) for one of the book's.
 */
export function drawSide(canvas: HTMLCanvasElement, seen: Seen | null, toScale: boolean): number {
  const box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(box.width * ratio), h = Math.round(box.height * ratio);
  if (!w || !h) return 0;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  const css = getComputedStyle(canvas), colour = (name: string): string => css.getPropertyValue(name).trim() || '#888';
  // (a sheet standing upright is as tall as the page is wide: fitted, it has to find room under the top as well)
  const width = seen?.pageWidth ?? box.width / 2, ground = 5 * ratio;
  const scale = toScale ? 1 : Math.min(box.width * 0.46, box.height * 0.78) / width, k = scale * ratio;
  const ox = w / 2, oy = h - ground, side = seen?.mirror ? -1 : 1;
  const X = (x: number): number => ox + side * x * k, Y = (z: number): number => oy - z * k;
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // The pages that lie, and the spine.
  ctx.strokeStyle = colour('--line'); ctx.lineWidth = 2 * ratio;
  ctx.beginPath(); ctx.moveTo(ox - width * k + ratio, oy); ctx.lineTo(ox + width * k - ratio, oy); ctx.stroke();
  ctx.strokeStyle = colour('--muted');
  ctx.beginPath(); ctx.moveTo(ox, oy - 4 * ratio); ctx.lineTo(ox, oy + 4 * ratio); ctx.stroke();
  if (!seen) return scale;
  // The sheet in the air, and the finger.
  ctx.strokeStyle = colour('--fg'); ctx.lineWidth = 3 * ratio;
  ctx.beginPath();
  const p = seen.section.points;
  for (let i = 0; i < p.length; i += 2) { if (i) ctx.lineTo(X(p[i]), Y(p[i + 1])); else ctx.moveTo(X(p[i]), Y(p[i + 1])); }
  ctx.stroke();
  const f = seen.section.finger;
  if (f) {
    ctx.fillStyle = colour('--accent'); ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(X(f.x), Y(f.z), Math.max(f.radius * k, 3 * ratio), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  return scale;
}
