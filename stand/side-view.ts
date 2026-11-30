// Side view: the sheet's cross-section as the model sees it — the page from its bottom edge.
import type { Section } from '../src/paper';

export interface Box { x: number; y: number; width: number; height: number }

const COLOURS: Record<string, string> = { above: '#2f5d8a', slipping: '#c77d1a', below: '#8a2b1d', edge: '#3d7a45' };

/**
 * Draws a section into `box`: the spine in the middle, the page's surface at 80% of the height,
 * the sheet as a line and the finger as a circle labelled with how it touches the sheet.
 */
export function drawSection(ctx: CanvasRenderingContext2D, section: Section, sheetWidth: number, box: Box, caption = ''): void {
  const scale = (box.width * 0.46) / sheetWidth, ox = box.x + box.width / 2, oy = box.y + box.height * 0.8;
  const X = (x: number): number => ox + x * scale, Y = (z: number): number => oy - z * scale;
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x, box.y, box.width, box.height); ctx.clip();
  ctx.fillStyle = '#fbf6ea'; ctx.fillRect(box.x, box.y, box.width, box.height);
  // The page underneath (right) and the pages already turned (left), and the spine between them.
  ctx.strokeStyle = '#c9b99a'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(X(-sheetWidth), oy + 0.5); ctx.lineTo(X(sheetWidth), oy + 0.5); ctx.stroke();
  ctx.fillStyle = '#7a6a55'; ctx.fillRect(ox - 1, oy - 4, 2, 8);
  // The finger.
  const f = section.finger;
  if (f) {
    const colour = COLOURS[f.contact];
    ctx.fillStyle = colour + '33'; ctx.strokeStyle = colour; ctx.lineWidth = 1.5;
    // On top of the sheet the finger stands on the point where they meet; underneath, it carries the sheet on its top.
    const centre = f.contact === 'above' ? f.z + f.radius : f.z - f.radius;
    ctx.beginPath(); ctx.arc(X(f.x), Y(centre), f.radius * scale, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colour; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.contact, Math.min(Math.max(X(f.x), box.x + 30), box.x + box.width - 30), oy + 16);
  }
  // The sheet.
  const p = section.points;
  ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < p.length; i += 2) { if (i) ctx.lineTo(X(p[i]), Y(p[i + 1])); else ctx.moveTo(X(p[i]), Y(p[i + 1])); }
  ctx.stroke();
  if (caption) { ctx.fillStyle = '#7a6a55'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(caption, box.x + 6, box.y + 14); }
  ctx.strokeStyle = '#d9cdb4'; ctx.lineWidth = 1; ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1);
  ctx.restore();
}
