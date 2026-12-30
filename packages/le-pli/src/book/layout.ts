// Where the pages lie in a box. CSS pixels; nothing here knows about the DOM.
import type { Display } from './leaves';

/** Space kept free around the pages, inside the box, for the lifted sheet. */
export interface Room { top: number; right: number; bottom: number; left: number }

/** A number, or up to four lengths in px written like CSS `padding`. Anything else is no room. */
export function parseRoom(value: string | number): Room {
  if (typeof value === 'number') { const v = Number.isFinite(value) && value > 0 ? value : 0; return { top: v, right: v, bottom: v, left: v }; }
  const parts = value.trim().split(/\s+/).filter(Boolean).map(p => (/^-?\d*\.?\d+(px)?$/.test(p) ? Math.max(0, parseFloat(p)) : NaN));
  if (parts.length < 1 || parts.length > 4 || parts.some(Number.isNaN)) return { top: 0, right: 0, bottom: 0, left: 0 };
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

/** How far a cover's boards reach past the leaves: px, a share of the leaf's width, or both. */
export interface Inset { px?: number; share?: number }

export interface BookLayout {
  /** One page; in a book with boards wider than its leaves, one board. */
  page: { width: number; height: number };
  /** One page inside such a book: smaller by the inset at the top, the bottom and the free edge (else the same as `page`). */
  leaf: { width: number; height: number };
  /** CSS px, whole. */
  inset: number;
  /** The spine's top end, from the box's top-left corner: the middle of a spread, the left edge of a single page. */
  spine: { x: number; y: number };
  /** The box's height: as given, or what the pages and the room need when the box has none. */
  height: number;
}

/**
 * Pages (the leaves) keep `aspect` (width / height of one page) and are as large as fits inside the box less the room,
 * two side by side in a spread, centred. `box.height` null: the height follows from the width.
 * Everything is in whole px: a page at a fraction of one has its lines rounded one way where it lies and another in its
 * picture, and they would jump (or break elsewhere) as it turns.
 */
export function layoutBook(box: { width: number; height: number | null }, o: { display: Display; aspect: number; room: Room; inset?: Inset | null }): BookLayout {
  const { room } = o, across = o.display === 'spread' ? 2 : 1;
  const aspect = Number.isFinite(o.aspect) && o.aspect > 0 ? o.aspect : 0.75;
  const width = Math.max(0, box.width - room.left - room.right), deep = box.height === null ? Infinity : Math.max(0, box.height - room.top - room.bottom);
  // The boards reach past the leaves by the inset, at the free edge once and above and below: so much less for the leaves.
  const px = Math.max(0, Math.round(o.inset?.px ?? 0)), share = Math.max(0, Math.min(0.2, o.inset?.share ?? 0));
  const leafWidth = Math.max(0, Math.floor(Math.min((width / across - px) / (1 + share), (deep - 2 * px) / (1 / aspect + 2 * share)) + 1e-6));
  const inset = leafWidth ? px + Math.round(leafWidth * share) : 0, leaf = { width: leafWidth, height: Math.round(leafWidth / aspect) };
  const page = { width: leaf.width + inset, height: leaf.height + 2 * inset };
  const height = box.height ?? page.height + room.top + room.bottom;
  const free = Math.max(0, height - room.top - room.bottom - page.height);
  const left = Math.floor(room.left + Math.max(0, width - page.width * across) / 2);
  return {
    page, leaf, inset,
    spine: { x: o.display === 'spread' ? left + page.width : left, y: Math.floor(room.top + free / 2) },
    height,
  };
}
