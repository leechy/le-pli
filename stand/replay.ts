// Headless replay: the stand's tools open this page, hand it a recording and get the outcome and a filmstrip back.
import { defaults, models, run } from '../packages/le-pli/src/paper';
import type { Recording } from './recording';
import { createScene } from './scene';

const FRAMES = 12;

const replay = {
  /** Model names and their parameter keys, for argument checking in the tools. */
  models: Object.fromEntries(Object.keys(models).map(name => [name, models[name]().params.map(p => p.key)])),

  /** Runs a recording through a model. With `frames`, also draws 12 frames evenly spaced from the first event to rest. */
  async run(recording: Recording, modelName: string, overrides: Record<string, number>, frames: boolean):
    Promise<{ settled: string | null; steps: number; checksum: string; values: Record<string, number>; frames: string[] }> {
    const make = models[modelName];
    if (!make) throw new Error(`unknown model "${modelName}"`);
    const values = { ...defaults(make()), ...overrides };
    const result = run(make(), recording.sheet, values, recording.events);
    const out: string[] = [];
    if (frames) {
      // A scene of exactly the recorded sheet size, with room around it for the lifted sheet.
      const host = document.createElement('div'); host.style.width = `${recording.sheet.width + 200}px`; document.body.replaceChildren(host);
      const scene = await createScene({ host, model: make(), values, perspective: 0.4, sheet: recording.sheet });
      for (let i = 0; i < FRAMES; i++) out.push(scene.frameAt(recording.events, Math.round((result.steps * i) / (FRAMES - 1))));
      scene.dispose(); host.remove();
    }
    return { ...result, values, frames: out };
  },
};
declare global { interface Window { replay: typeof replay } }
window.replay = replay;
document.title = 'ready';
