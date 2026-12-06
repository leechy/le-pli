// The stand's controls. Two modes:
//   Play — nothing is recorded or asked; the sliders are there to experiment with.
//   Rate — every gesture ends in a rating window over the page; until it is saved or cancelled no new gesture can start.
import { PAPERS, defaults, models, type PaperModel } from '../packages/le-pli/src/paper';
import { toRecording, toReview } from './recorder';
import type { Recording } from './recording';
import type { GestureResult, Outcome, StandScene } from './scene';
import { drawSection } from './side-view';
import type { Store } from './store';

export interface Saved { recordingId: string; reviewId: string }
export interface Ui { /** Every successful save of this session, oldest first. */ readonly saved: Saved[] }

interface Preset { model: string; values: Record<string, number>; perspective: number }
const PRESETS_KEY = 'le-pli-stand-presets';
const PAPER_PREFIX = 'paper: '; // built-in presets of the rod model

const h = (html: string): HTMLElement => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };

export function mountUi(root: HTMLElement, bar: HTMLElement, sceneHost: HTMLElement, scene: StandScene, store: Store, initial: { model: PaperModel; perspective: number }): Ui {
  let model = initial.model, values = defaults(model), perspective = initial.perspective;
  let mode: 'play' | 'rate' = 'play';
  /** The gesture in the rating window: a fresh one, or a replay of a saved recording. */
  let pending: {
    outcome: Outcome; gesture: GestureResult; recording: Recording | null;
    /** The model, values and perspective the outcome was produced with — not whatever the sliders say later. */
    made: { model: string; values: Record<string, number>; perspective: number };
  } | null = null;
  let expected: boolean | null = null, natural: number | null = null, saving = false;
  const saved: Saved[] = [];

  // The mode switch sits above the page, also on a narrow screen where everything else goes under it.
  bar.append(h(`
    <div class="row modes">
      <button data-ui=mode-play>Play</button><button data-ui=mode-rate>Rate</button>
      <label class=check><input type=checkbox data-ui=side> side view</label>
      <span class=preset>preset: <b data-ui=preset-current></b></span>
    </div>`));
  // The model's cross-section, for models that have one: what the sheet does, seen from the page's bottom edge.
  const sideCanvas = h('<canvas data-ui=side-view width=840 height=300 hidden></canvas>') as HTMLCanvasElement;
  bar.append(sideCanvas);
  root.append(h(`
    <aside data-ui=panel>
      <label>Model <select data-ui=model>${Object.keys(models).map(n => `<option>${n}</option>`).join('')}</select></label>
      <div data-ui=params></div>
      <label>Perspective <output data-out=perspective></output><input type=range data-ui=perspective min=0 max=1 step=0.05></label>
      <label>Pause after letting go, ms <output data-out=pause></output><input type=range data-ui=pause min=0 max=3000 step=100></label>
      <div class=row><select data-ui=presets><option value="">preset…</option></select>
        <input data-ui=preset-name placeholder="name" size=8><button data-ui=preset-save>save preset</button></div>
    </aside>`));
  root.append(h(`<section class=saved><h2>Saved gestures</h2><ul data-ui=recordings></ul></section>`));
  // The rating window lies over the page, inside the scene's host.
  const rating = h(`
    <form data-ui=rating hidden>
      <p data-ui=outcome></p>
      <div class=row>Expected the page to turn?
        <button type=button data-ui=expected-yes>yes</button><button type=button data-ui=expected-no>no</button></div>
      <div class=row>Natural? ${[1, 2, 3, 4, 5].map(n => `<button type=button data-ui=natural-${n}>${n}</button>`).join('')}</div>
      <input data-ui=note placeholder="note (optional)" maxlength=2000>
      <p data-ui=error hidden></p>
      <div class="row end"><button type=button data-ui=cancel>Cancel</button><button type=button data-ui=save disabled>Save</button></div>
    </form>`);
  sceneHost.append(rating);
  // Touches on the window must not reach the page under it.
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) rating.addEventListener(type, e => e.stopPropagation());
  rating.addEventListener('submit', e => e.preventDefault());

  const all = [bar, root, rating];
  const $ = <T extends HTMLElement = HTMLElement>(name: string): T => { for (const r of all) { const el = r.matches(`[data-ui=${name}]`) ? r : r.querySelector<T>(`[data-ui=${name}]`); if (el) return el as T; } throw new Error(`no [data-ui=${name}]`); };
  const saveButton = $<HTMLButtonElement>('save'), note = $<HTMLInputElement>('note'), error = $('error');
  const params = $('params'), list = $('recordings'), presets = $<HTMLSelectElement>('presets');

  // ---- presets (kept in this browser) ----
  const loadPresets = (): Record<string, Preset> => { try { return JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '{}') as Record<string, Preset>; } catch { return {}; } };
  const same = (p: Preset): boolean => p.model === model.name && p.perspective === perspective
    && Object.keys(values).length === Object.keys(p.values).length && Object.keys(values).every(k => p.values[k] === values[k]);
  /** Name of the saved preset the current settings match, so that ratings can be told apart later. */
  function presetName(): string {
    for (const [name, p] of Object.entries(loadPresets())) if (same(p)) return name;
    if (model.name === 'rod') for (const [name, v] of Object.entries(PAPERS)) if (Object.keys(v).every(k => values[k] === v[k])) return PAPER_PREFIX + name;
    return 'custom';
  }
  function listPresets(): void {
    const papers = model.name === 'rod' ? Object.keys(PAPERS).map(n => PAPER_PREFIX + n) : [];
    presets.replaceChildren(h('<option value="">preset…</option>'), ...[...papers, ...Object.keys(loadPresets())].map(n => { const o = document.createElement('option'); o.textContent = n; return o; }));
  }
  $('preset-save').addEventListener('click', () => {
    const name = $<HTMLInputElement>('preset-name').value.trim();
    if (!name) return;
    try { localStorage.setItem(PRESETS_KEY, JSON.stringify({ ...loadPresets(), [name]: { model: model.name, values, perspective } })); } catch { /* storage unavailable */ }
    listPresets(); presets.value = name; paint();
  });
  presets.addEventListener('change', () => {
    const name = presets.value;
    if (name.startsWith(PAPER_PREFIX)) { const v = (PAPERS as Record<string, Record<string, number>>)[name.slice(PAPER_PREFIX.length)]; if (v) apply(models.rod(), v, perspective); return; }
    const p = loadPresets()[name];
    if (p && models[p.model]) apply(models[p.model](), p.values, p.perspective);
  });

  // ---- model and parameters ----
  function buildParams(): void {
    params.replaceChildren(...model.params.map(p => {
      const row = h(`<label>${p.label} <output></output><input type=range data-param="${p.key}" min=${p.min} max=${p.max} step=${p.step}></label>`);
      const input = row.querySelector('input')!, out = row.querySelector('output')!;
      input.value = String(values[p.key]); out.textContent = input.value;
      input.addEventListener('input', () => { values[p.key] = Number(input.value); out.textContent = input.value; if (!pending) scene.setModel(model, values); paint(); });
      return row;
    }));
  }
  function apply(next: PaperModel, v: Record<string, number>, persp: number): void {
    model = next; values = { ...defaults(next), ...v }; perspective = persp;
    $<HTMLSelectElement>('model').value = model.name;
    $<HTMLInputElement>('perspective').value = String(perspective); root.querySelector('[data-out=perspective]')!.textContent = String(perspective);
    buildParams(); listPresets();
    if (!pending) { scene.setModel(model, values); scene.setPerspective(perspective); }
    paint();
  }
  $<HTMLSelectElement>('model').addEventListener('change', e => apply(models[(e.target as HTMLSelectElement).value](), {}, perspective));
  $<HTMLInputElement>('perspective').addEventListener('input', e => {
    perspective = Number((e.target as HTMLInputElement).value); root.querySelector('[data-out=perspective]')!.textContent = String(perspective);
    if (!pending) scene.setPerspective(perspective);
    paint();
  });
  // The pause is a setting of the stand, not of the model, but it shapes what the person felt: it is saved with the values.
  let pauseMs = 1000;
  const pause = $<HTMLInputElement>('pause');
  const showPause = (): void => { pause.value = String(pauseMs); root.querySelector('[data-out=pause]')!.textContent = String(pauseMs); scene.pauseMs = pauseMs; };
  pause.addEventListener('input', () => { pauseMs = Number(pause.value); showPause(); });
  showPause();
  const made = (): { model: string; values: Record<string, number>; perspective: number } => ({ model: model.name, values: { ...values, pauseMs }, perspective });

  // ---- side view ----
  const side = $<HTMLInputElement>('side');
  function drawSide(): void {
    const section = scene.model.section;
    sideCanvas.hidden = !side.checked || !section;
    if (sideCanvas.hidden || !section) return;
    drawSection(sideCanvas.getContext('2d')!, section, scene.sheet.width, { x: 0, y: 0, width: sideCanvas.width, height: sideCanvas.height });
  }
  side.addEventListener('change', drawSide);
  scene.onframe = drawSide;

  // ---- modes ----
  function setMode(next: 'play' | 'rate'): void {
    if (pending || saving) return; // the window must be answered first
    mode = next; paint();
  }
  $('mode-play').addEventListener('click', () => setMode('play'));
  $('mode-rate').addEventListener('click', () => setMode('rate'));

  function paint(): void {
    $('mode-play').classList.toggle('on', mode === 'play'); $('mode-rate').classList.toggle('on', mode === 'rate');
    $('panel').hidden = mode === 'rate';
    $('preset-current').textContent = presetName();
    rating.hidden = !pending;
    scene.enabled = !pending && !saving; // no new gesture while one is waiting for its rating
    const replay = !!pending?.recording && !pending.gesture.live;
    $('expected-yes').classList.toggle('on', expected === true); $('expected-no').classList.toggle('on', expected === false);
    // Whether a turn was expected belongs to the gesture; for a replay it was answered when the gesture was saved.
    for (const b of [$<HTMLButtonElement>('expected-yes'), $<HTMLButtonElement>('expected-no')]) b.disabled = saving || replay;
    for (let n = 1; n <= 5; n++) { const b = $<HTMLButtonElement>(`natural-${n}`); b.classList.toggle('on', natural === n); b.disabled = saving; }
    drawSide();
    // Both answers are required; a replay carries its expectation (possibly "not answered") from the recording.
    saveButton.disabled = saving || natural === null || (!replay && expected === null);
    $<HTMLButtonElement>('cancel').disabled = saving;
  }
  function openRating(next: NonNullable<typeof pending>, label: string): void {
    pending = next; natural = null; note.value = ''; expected = next.recording ? next.recording.expectedFlip : null;
    $('outcome').textContent = label; error.hidden = true; saveButton.textContent = 'Save';
    paint();
  }
  function closeRating(): void {
    pending = null; paint();
    // Every gesture is rated under the same conditions: the first page, and whatever the controls say now.
    scene.setModel(model, values); scene.setPerspective(perspective); scene.reset();
  }
  $('expected-yes').addEventListener('click', () => { expected = true; paint(); });
  $('expected-no').addEventListener('click', () => { expected = false; paint(); });
  for (let n = 1; n <= 5; n++) $(`natural-${n}`).addEventListener('click', () => { natural = n; paint(); });
  $('cancel').addEventListener('click', () => { if (!saving) closeRating(); });

  saveButton.addEventListener('click', async () => {
    const p = pending;
    if (!p || saving) return;
    // Everything that goes into the documents is fixed here, before the first await.
    const answers = { expected, natural, note: note.value };
    saving = true; error.hidden = true; paint();
    try {
      // The recording is saved once; if only the review fails, a retry does not create a second recording.
      if (!p.recording) { const rec = toRecording(p.gesture, answers.expected); await store.saveRecording(rec); p.recording = rec; }
      const review = toReview(p.recording, p.outcome, p.made.model, p.made.values, p.made.perspective, answers.natural, answers.note);
      await store.saveReview(review);
      saved.push({ recordingId: p.recording.id, reviewId: review.id });
      saving = false; closeRating();
      void refresh();
    } catch (e) {
      saving = false;
      error.textContent = `not saved: ${(e as Error).message}`; error.hidden = false; saveButton.textContent = 'retry';
      paint();
    }
  });

  scene.ongesture = g => { if (mode === 'rate' && !pending) openRating({ outcome: g.settled, gesture: { ...g, live: true }, recording: null, made: made() }, `gesture: ${g.settled}`); };

  // ---- saved gestures ----
  async function refresh(): Promise<void> {
    let recordings: Recording[];
    try { recordings = await store.listRecordings(); } catch (e) { const li = document.createElement('li'); li.textContent = `could not load: ${(e as Error).message}`; list.replaceChildren(li); return; }
    list.replaceChildren(...recordings.slice(0, 50).map(rec => {
      const intent = rec.expectedFlip === null ? '—' : rec.expectedFlip ? 'turn' : 'no turn';
      const li = h('<li><button data-ui=replay>replay</button> <span></span></li>'); li.dataset.id = rec.id;
      li.querySelector('span')!.textContent = `${rec.createdAt.slice(0, 16).replace('T', ' ')} · ${rec.sheet.width}×${rec.sheet.height} · ${(rec.durationMs / 1000).toFixed(1)} s · expected: ${intent}`;
      const button = li.querySelector('button')!, label = li.querySelector('span')!;
      button.addEventListener('click', async () => {
        if (pending || saving) return; // first answer the window that is open
        if (rec.sheet.width !== scene.sheet.width || rec.sheet.height !== scene.sheet.height) {
          label.textContent += ` — recorded on another sheet size; this screen shows ${scene.sheet.width}×${scene.sheet.height}`; return;
        }
        const was = made();
        scene.reset(); scene.enabled = false;
        try {
          const result = await scene.play(rec.events);
          if (mode === 'rate') openRating({ outcome: result.settled, gesture: { ...result, live: false }, recording: rec, made: was }, `replay: ${result.settled}`);
          else { scene.reset(); paint(); }
        } catch { paint(); } // cancelled by a resize or another action
      });
      return li;
    }));
  }

  apply(model, values, perspective); listPresets(); paint(); void refresh();
  return { saved };
}
