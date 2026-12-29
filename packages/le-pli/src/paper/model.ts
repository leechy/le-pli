import type { Size } from '../capture/types';

/** A touch on the sheet. Sheet coordinates: CSS pixels, origin at the page's top-left corner, y down. */
export interface Pointer { id: number; x: number; y: number }

export interface ParamSpec { key: string; label: string; min: number; max: number; step: number; value: number }

export type Settled = 'flipped' | 'returned';

/** Cross-section of the sheet, for models that have one: the page seen from its bottom edge. */
export interface Section {
  /** x, z pairs from the spine to the free edge, in sheet units; x < 0 is left of the spine. */
  points: Float32Array;
  /**
   * The finger, a circle of `radius` around (`x`, `z`), and how it touches the sheet:
   * `above` presses it down, `slipping` is letting it run out from underneath, `below` carries it from underneath,
   * `edge` carries it by its free edge.
   */
  finger: { x: number; /** Height of the finger's centre above the page. */ z: number; radius: number; contact: 'above' | 'slipping' | 'below' | 'carried' | 'edge' | 'caught' } | null;
}

/**
 * A model of a sheet of paper hinged along its left edge (the spine).
 *
 * Rules every model keeps:
 * - Deterministic: no random numbers, no clocks. It advances only through `step`, always by `STEP` seconds.
 * - A flat sheet is exactly flat: every z is 0, x and y sit on the regular grid.
 * - The spine (left column of vertices) never moves.
 */
export interface PaperModel {
  readonly name: string;
  readonly params: ParamSpec[];
  /** Flat sheet of the given size, nothing held. */
  reset(sheet: Size, values: Record<string, number>, pose?: Pose): void;
  /** Advance by one fixed step. `pointers` are the touches currently on the sheet, in order of first contact. */
  step(dt: number, pointers: readonly Pointer[]): void;
  /** Vertex grid, row-major, xyz per vertex in sheet units; z points at the viewer, the flat sheet is z = 0. */
  readonly mesh: { cols: number; rows: number; positions: Float32Array };
  /** Lets go of the sheet whoever holds it, and says which side it goes to from here (it still has to get there). */
  land?(): Settled;
  /** Set once the sheet has come to rest with no pointers down; null while it moves, is held, or was never stepped. */
  readonly settled: Settled | null;
  /** Present on models that work in the cross-section. */
  readonly section?: Section;
}

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 120;


export function defaults(model: PaperModel): Record<string, number> {
  return Object.fromEntries(model.params.map(p => [p.key, p.value]));
}

/** Fills `positions` with the flat grid for a sheet. */
/** How the book lies: the angle between the page and the other half, radians (default π: flat open), and which the sheet lies on. */
export interface Pose { opening?: number; /** It starts turned: lying on the other half, in the hand of the finger that comes. */ turned?: boolean }

export function flatGrid(positions: Float32Array, cols: number, rows: number, sheet: Size): void {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    positions[i] = (c * sheet.width) / (cols - 1); positions[i + 1] = (r * sheet.height) / (rows - 1); positions[i + 2] = 0;
  }
}
