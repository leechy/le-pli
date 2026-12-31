// The shade by the spine, in numbers. In a file of its own: the start before the library (boot.ts) needs them and nothing else.

/** The shade by the spine: its colour, and how far it reaches, as a fraction of the page's width. */
export const GUTTER_TINT = [60, 40, 0] as const, GUTTER_WIDTH = 0.09;

/**
 * How dark a page gets toward the spine, by its paper: thin leaves of a flat pile hardly go down to it, a sewn book's do.
 * Boards do not bend at all.
 */
export const GUTTER: Record<string, number> = { newspaper: 0.07, magazine: 0.1, book: 0.13, card: 0.05, hard: 0 };
