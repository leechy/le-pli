import { createBoardModel } from './board-model';
import { createCurlModel } from './curl-model';
import { models } from './model';
import { createRodModel } from './rod-model';

models.curl = createCurlModel;
models.rod = createRodModel;
models.board = createBoardModel;

export { STEP, defaults, flatGrid, models } from './model';
export type { PaperModel, ParamSpec, Pointer, Section, Settled } from './model';
export { checksum, pointersAt, run, stepTime } from './timeline';
export type { TimedEvent } from './timeline';
export { createCurlModel } from './curl-model';
export { createBoardModel } from './board-model';
export { createRodModel, PAPERS } from './rod-model';
