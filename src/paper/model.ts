import type { Size } from '../capture/types';

/** A touch on the sheet. Sheet coordinates: CSS pixels, origin at the page's top-left corner, y down. */
export interface Pointer { id: number; x: number; y: number }

export interface ParamSpec { key: string; label: string; min: number; max: number; step: number; value: number }

export type Settled = 'flipped' | 'returned';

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
  reset(sheet: Size, values: Record<string, number>): void;
  /** Advance by one fixed step. `pointers` are the touches currently on the sheet, in order of first contact. */
  step(dt: number, pointers: readonly Pointer[]): void;
  /** Vertex grid, row-major, xyz per vertex in sheet units; z points at the viewer, the flat sheet is z = 0. */
  readonly mesh: { cols: number; rows: number; positions: Float32Array };
  /** Set once the sheet has come to rest with no pointers down; null while it moves, is held, or was never stepped. */
  readonly settled: Settled | null;
}

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 120;

/** Model factories by name; filled in src/paper/index.ts. */
export const models: Record<string, () => PaperModel> = {};

export function defaults(model: PaperModel): Record<string, number> {
  return Object.fromEntries(model.params.map(p => [p.key, p.value]));
}

/** Fills `positions` with the flat grid for a sheet. */
export function flatGrid(positions: Float32Array, cols: number, rows: number, sheet: Size): void {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 3;
    positions[i] = (c * sheet.width) / (cols - 1); positions[i + 1] = (r * sheet.height) / (rows - 1); positions[i + 2] = 0;
  }
}
