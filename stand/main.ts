import { defaults, models, run, type PaperModel } from '../packages/le-pli/src/paper';
import { makePage } from './fixture';
import { toRecording, toReview } from './recorder';
import { validateRecording, validateReview, type PointerEventRecord } from './recording';
import { createScene, type GestureResult } from './scene';
import { store } from './store';
import { mountUi, type Saved } from './ui';

// `?bare` shows the scene alone (tests and tools); otherwise the controls are mounted around it.
const bare = new URLSearchParams(location.search).has('bare');
const host = document.getElementById('scene')!;
const model: PaperModel = models.curl();
// ?capture=fo forces the foreignObject fallback, to compare the two ways of capturing on one device.
const capture = new URLSearchParams(location.search).get('capture') === 'fo' ? 'foreign-object' : 'auto';
const scene = await createScene({ host, model, values: defaults(model), perspective: 0.4, capture });

const stand = {
  scene,
  /** Finished gestures, oldest first (bare mode). */
  gestures: [] as GestureResult[],
  /** Successful saves of this session (with the controls). */
  saved: [] as Saved[],
  sheetRect: () => scene.sheetRect(),
  /** The same events through a fresh model, without the screen: what a replay must reproduce. */
  rerun(events: PointerEventRecord[], overrides: Record<string, number> = {}, name = 'curl') { const m = models[name](); return run(m, scene.sheet, { ...defaults(m), ...overrides }, events); },
  /** Bare mode: another model with its default values. */
  useModel(name: string) { const m = models[name](); scene.setModel(m, defaults(m)); },
  /** Bare mode: the curl model with some values changed. */
  useValues(overrides: Record<string, number>) { const m = models.curl(); scene.setModel(m, { ...defaults(m), ...overrides }); },
  toRecording, toReview, validateRecording, validateReview, store,
};
declare global { interface Window { stand: typeof stand } }
window.stand = stand;

if (bare) {
  scene.ongesture = g => { stand.gestures.push(g); };
  // Tests compare the scene with an untouched copy of the first page.
  const ref = document.createElement('div'); ref.id = 'ref'; document.body.append(ref);
  makePage(ref, 'Chapitre trois. Le papier');
  await document.fonts.ready;
} else {
  stand.saved = mountUi(document.getElementById('controls')!, document.getElementById('bar')!, host, scene, store, { model, perspective: 0.4 }).saved;
}
document.title = 'ready';
