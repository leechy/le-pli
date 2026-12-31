// Where a closed book lies: a spread keeps room for two pages, and with only one side of it there, that side is in the middle.
import type { PaperModel } from '../paper/model';
import type { Frame } from './book';

/** How far a leaf's free edge is from the spine, all along it: 1 lying right of it, -1 lying left. */
function reach(mesh: PaperModel['mesh'], width: number, mirror: boolean): number {
  const { cols, rows, positions: p } = mesh; let sum = 0;
  for (let r = 0; r < rows; r++) sum += p[((r + 1) * cols - 1) * 3];
  return Math.max(-1, Math.min(1, sum / rows / width)) * (mirror ? -1 : 1);
}

/**
 * How far to move a book of `pages` pages, shown in spreads, for what there is of it to be in the middle: in widths of a
 * page, -0.5 closed at the front, 0.5 closed at the back, 0 open. On the way it goes by where the cover (the first leaf,
 * the last one) is, so the book moves as the cover does: with the finger, at a throw, or among the leaves of a jump.
 */
export function offCentre(f: Frame, pages: number, mesh: PaperModel['mesh'], width: number): number {
  if (!pages || width <= 0) return 0;
  const last = Math.ceil(pages / 2) - 1;
  let front = f.left === null ? 1 : 0, back = pages % 2 === 0 && f.under === null ? 1 : 0;
  for (const s of [...(f.trailing ?? []), ...(f.sheet ? [{ ...f.sheet, mesh }] : [])]) {
    const leaf = Math.floor(s.front / 2); if (leaf !== 0 && leaf !== last) continue;
    const x = reach(s.mesh, width, s.mirror);
    if (leaf === 0) front = (1 + x) / 2;
    if (leaf === last && pages % 2 === 0) back = (1 - x) / 2;
  }
  return (back - front) / 2;
}
