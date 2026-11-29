import type { Align, AlignAxis, Fit, Rect, Size } from './types';

/** Sizes within half a CSS pixel count as equal. */
const TOLERANCE = 0.5;

const offset = (free: number, axis: AlignAxis): number => (axis === 'start' ? 0 : axis === 'center' ? free / 2 : free);

/**
 * Where an element of size `el` lies on a `sheet`, in fractions of the sheet.
 * The returned `fit` differs from the requested one when `layout` did not apply.
 */
export function computeRect(el: Size, sheet: Size, fit: Fit, align: Align = {}): { rect: Rect; fit: Fit } {
  if (fit === 'layout') {
    if (Math.abs(el.width - sheet.width) <= TOLERANCE && Math.abs(el.height - sheet.height) <= TOLERANCE)
      return { fit, rect: { x: 0, y: 0, width: 1, height: 1 } };
    console.warn(`le-pli: page is ${el.width}×${el.height}, sheet is ${sheet.width}×${sheet.height}; "layout" fit falls back to "none"`);
    fit = 'none';
  }
  const empty = el.width <= 0 || el.height <= 0;
  const scale = fit === 'contain' && !empty ? Math.min(sheet.width / el.width, sheet.height / el.height) : 1;
  const width = empty ? 0 : (el.width * scale) / sheet.width;
  const height = empty ? 0 : (el.height * scale) / sheet.height;
  const fallback: AlignAxis = fit === 'contain' ? 'center' : 'start';
  const x = empty ? 0 : offset(1 - width, align.x ?? fallback);
  const y = empty ? 0 : offset(1 - height, align.y ?? fallback);
  return { fit, rect: { x, y, width, height } };
}
