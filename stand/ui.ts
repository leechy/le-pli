// The stand's controls: model and its sliders, rating of the last gesture, saved gestures and their replay.
import { defaults, models, type PaperModel, type Settled } from '../src/paper';
import { toRecording, toReview } from './recorder';
import type { Recording } from './recording';
import type { GestureResult, StandScene } from './scene';
import type { Store } from './store';

export interface Saved { recordingId: string; reviewId: string }
export interface Ui { /** Every successful save of this session, oldest first. */ readonly saved: Saved[] }

interface Preset { model: string; values: Record<string, number>; perspective: number }
const PRESETS_KEY = 'le-pli-stand-presets';

const h = (html: string): HTMLElement => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };

export function mountUi(root: HTMLElement, scene: StandScene, store: Store, initial: { model: PaperModel; perspective: number }): Ui {
  let model = initial.model, values = defaults(model), perspective = initial.perspective;
  /** The gesture waiting to be rated: a fresh one, or a replay of a saved recording. */
  let pending: { outcome: Settled; gesture: GestureResult; recording: Recording | null } | null = null;
  let expected: boolean | null = null, natural: number | null = null;
  const saved: Saved[] = [];

  root.append(h(`
    <aside class=panel>
      <label>Model <select data-ui=model>${Object.keys(models).map(n => `<option>${n}</option>`).join('')}</select></label>
      <div data-ui=params></div>
      <label>Perspective <output data-out=perspective></output><input type=range data-ui=perspective min=0 max=1 step=0.05></label>
      <div class=row><select data-ui=presets><option value="">preset…</option></select>
        <input data-ui=preset-name placeholder="name" size=8><button data-ui=preset-save>save preset</button></div>
    </aside>`));
  root.append(h(`
    <section class=rating>
      <p data-ui=status>make a gesture on the page</p>
      <div class=row>Expected the page to turn?
        <button data-ui=expected-yes>yes</button><button data-ui=expected-no>no</button></div>
      <div class=row>Natural? ${[1, 2, 3, 4, 5].map(n => `<button data-ui=natural-${n}>${n}</button>`).join('')}</div>
      <div class=row><input data-ui=note placeholder="note" maxlength=2000><button data-ui=save disabled>save</button></div>
    </section>`));
  root.append(h(`<section class=saved><h2>Saved gestures</h2><ul data-ui=recordings></ul></section>`));

  const $ = <T extends HTMLElement = HTMLElement>(name: string): T => root.querySelector<T>(`[data-ui=${name}]`)!;
  const status = $('status'), saveButton = $<HTMLButtonElement>('save'), note = $<HTMLInputElement>('note');
  const params = $('params'), list = $('recordings'), presets = $<HTMLSelectElement>('presets');

  // ---- model and parameters ----
  function buildParams(): void {
    params.replaceChildren(...model.params.map(p => {
      const row = h(`<label>${p.label} <output></output><input type=range data-param="${p.key}" min=${p.min} max=${p.max} step=${p.step}></label>`);
      const input = row.querySelector('input')!, out = row.querySelector('output')!;
      input.value = String(values[p.key]); out.textContent = input.value;
      input.addEventListener('input', () => { values[p.key] = Number(input.value); out.textContent = input.value; scene.setModel(model, values); dropPending(); });
      return row;
    }));
  }
  function apply(next: PaperModel, v: Record<string, number>, persp: number): void {
    model = next; values = { ...defaults(next), ...v }; perspective = persp;
    $<HTMLSelectElement>('model').value = model.name;
    $<HTMLInputElement>('perspective').value = String(perspective); root.querySelector('[data-out=perspective]')!.textContent = String(perspective);
    buildParams(); scene.setModel(model, values); scene.setPerspective(perspective); dropPending();
  }
  $<HTMLSelectElement>('model').addEventListener('change', e => apply(models[(e.target as HTMLSelectElement).value](), {}, perspective));
  $<HTMLInputElement>('perspective').addEventListener('input', e => {
    perspective = Number((e.target as HTMLInputElement).value); root.querySelector('[data-out=perspective]')!.textContent = String(perspective); scene.setPerspective(perspective);
  });

  // ---- presets (kept in this browser) ----
  const loadPresets = (): Record<string, Preset> => { try { return JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '{}') as Record<string, Preset>; } catch { return {}; } };
  function listPresets(): void {
    presets.replaceChildren(h('<option value="">preset…</option>'), ...Object.keys(loadPresets()).map(n => { const o = document.createElement('option'); o.textContent = n; return o; }));
  }
  $('preset-save').addEventListener('click', () => {
    const name = $<HTMLInputElement>('preset-name').value.trim();
    if (!name) return;
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify({ ...loadPresets(), [name]: { model: model.name, values, perspective } })); } catch { /* storage unavailable */ }
    listPresets(); presets.value = name;
  });
  presets.addEventListener('change', () => { const p = loadPresets()[presets.value]; if (p && models[p.model]) apply(models[p.model](), p.values, p.perspective); });

  // ---- rating ----
  function paint(): void {
    $('expected-yes').classList.toggle('on', expected === true); $('expected-no').classList.toggle('on', expected === false);
    for (let n = 1; n <= 5; n++) $(`natural-${n}`).classList.toggle('on', natural === n);
    saveButton.disabled = !pending;
    // Whether a turn was expected belongs to the gesture; for a replay it was answered when the gesture was saved.
    for (const b of [$<HTMLButtonElement>('expected-yes'), $<HTMLButtonElement>('expected-no')]) b.disabled = !pending || !!pending.recording;
    for (let n = 1; n <= 5; n++) $<HTMLButtonElement>(`natural-${n}`).disabled = !pending;
  }
  function setPending(next: typeof pending, label: string): void {
    pending = next; natural = null; note.value = ''; expected = next?.recording ? next.recording.expectedFlip : null;
    saveButton.textContent = 'save'; status.textContent = label; paint();
  }
  /** Changing the model or its values makes an unsaved outcome stale. */
  function dropPending(): void { if (pending) setPending(null, 'make a gesture on the page'); }
  $('expected-yes').addEventListener('click', () => { expected = expected === true ? null : true; paint(); });
  $('expected-no').addEventListener('click', () => { expected = expected === false ? null : false; paint(); });
  for (let n = 1; n <= 5; n++) $(`natural-${n}`).addEventListener('click', () => { natural = natural === n ? null : n; paint(); });

  saveButton.addEventListener('click', async () => {
    const p = pending;
    if (!p) return;
    saveButton.disabled = true; status.textContent = 'saving…';
    try {
      // The recording is saved once; if only the review fails, a retry does not create a second recording.
      if (!p.recording) { const rec = toRecording(p.gesture, expected); await store.saveRecording(rec); p.recording = rec; }
      const review = toReview(p.recording, p.outcome, model.name, values, perspective, natural, note.value);
      await store.saveReview(review);
      saved.push({ recordingId: p.recording.id, reviewId: review.id });
      setPending(null, 'saved');
      scene.reset();
      void refresh();
    } catch (e) {
      status.textContent = `not saved: ${(e as Error).message}`; saveButton.textContent = 'retry'; saveButton.disabled = false;
    }
  });

  scene.ongesture = g => setPending({ outcome: g.settled, gesture: g, recording: null }, `gesture: ${g.settled}`);

  // ---- saved gestures ----
  async function refresh(): Promise<void> {
    let all: Recording[];
    try { all = await store.listRecordings(); } catch (e) { list.replaceChildren(h(`<li>could not load: ${(e as Error).message}</li>`)); return; }
    list.replaceChildren(...all.slice(0, 50).map(rec => {
      const intent = rec.expectedFlip === null ? '—' : rec.expectedFlip ? 'turn' : 'no turn';
      const li = h(`<li data-id="${rec.id}"><button data-ui=replay>replay</button> <span></span></li>`);
      li.querySelector('span')!.textContent = `${rec.createdAt.slice(0, 16).replace('T', ' ')} · ${rec.sheet.width}×${rec.sheet.height} · ${(rec.durationMs / 1000).toFixed(1)} s · expected: ${intent}`;
      li.querySelector('button')!.addEventListener('click', async () => {
        if (rec.sheet.width !== scene.sheet.width || rec.sheet.height !== scene.sheet.height) {
          setPending(null, `recorded on a ${rec.sheet.width}×${rec.sheet.height} sheet; this screen shows ${scene.sheet.width}×${scene.sheet.height}`); return;
        }
        setPending(null, 'replaying…');
        scene.reset();
        try {
          const result = await scene.play(rec.events);
          setPending({ outcome: result.settled, gesture: result, recording: rec }, `replay: ${result.settled}`);
        } catch (e) { setPending(null, (e as Error).message); }
      });
      return li;
    }));
  }

  apply(model, values, perspective); listPresets(); paint(); void refresh();
  return { saved };
}
