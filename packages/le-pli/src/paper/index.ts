import { createBoardModel } from './board-model';
import { createCurlModel } from './curl-model';
import type { PaperModel } from './model';
import { createRodModel } from './rod-model';

/** Model factories by name. A plain constant, not filled in at import: bundlers drop such side effects. */
export const models: Record<string, () => PaperModel> = { curl: createCurlModel, rod: createRodModel, board: createBoardModel };

export { STEP, defaults, flatGrid } from './model';
export type { PaperModel, ParamSpec, Pointer, Pose, Section, Settled } from './model';
export { checksum, pointersAt, run, stepTime } from './timeline';
export type { TimedEvent } from './timeline';
export { createCurlModel } from './curl-model';
export { createBoardModel } from './board-model';
export { createRodModel, PAPERS } from './rod-model';
