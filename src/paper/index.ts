import { createCurlModel } from './curl-model';
import { models } from './model';

models.curl = createCurlModel;

export { STEP, defaults, flatGrid, models } from './model';
export type { PaperModel, ParamSpec, Pointer, Settled } from './model';
export { checksum, pointersAt, run, stepTime } from './timeline';
export type { TimedEvent } from './timeline';
export { createCurlModel } from './curl-model';
