import { defaults, models, run, type PaperModel } from '../src/paper';
import { makePage } from './fixture';
import { toRecording, toReview } from './recorder';
import { validateRecording, validateReview, type PointerEventRecord } from './recording';
import { createScene, type GestureResult } from './scene';
import { store } from './store';

const bare = new URLSearchParams(location.search).has('bare');
const host = document.getElementById('scene')!;
const model: PaperModel = models.curl();
const scene = await createScene({ host, model, values: defaults(model), perspective: 0.4 });

const stand = {
  scene,
  /** Finished gestures, oldest first. */
  gestures: [] as GestureResult[],
  sheetRect: () => scene.sheetRect(),
  /** The same events through a fresh model, without the screen: what a replay must reproduce. */
  rerun(events: PointerEventRecord[]) { const m = models.curl(); return run(m, scene.sheet, defaults(m), events); },
  toRecording, toReview, validateRecording, validateReview, store,
};
scene.ongesture = g => { stand.gestures.push(g); };
declare global { interface Window { stand: typeof stand } }
window.stand = stand;

if (bare) {
  // Tests compare the scene with an untouched copy of the first page.
  const ref = document.createElement('div'); ref.id = 'ref'; document.body.append(ref);
  makePage(ref, 'Глава третья. Бумага');
  await document.fonts.ready;
}
document.title = 'ready';
