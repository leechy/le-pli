// Headless side-view filmstrips: the stand's tool opens this page and asks for scripted scenarios.
import { STEP, checksum, defaults, models, pointersAt, stepTime, PAPERS } from '../packages/le-pli/src/paper';
import { scenarios } from './scenarios';
import { drawSection } from './side-view';

const SHEET = { width: 600, height: 800 }, COLS = 4, ROWS = 3, FRAME = { width: 420, height: 230 };

const side = {
  scenarios: Object.keys(scenarios),
  papers: Object.keys(PAPERS),

  /** Runs one scenario and returns the outcome and a 4 × 3 filmstrip (PNG data URL) from the first touch to rest. */
  run(name: string, paper: string, overrides: Record<string, number>, modelName = 'rod'): { settled: string; steps: number; checksum: string; contacts: string; png: string } {
    const scenario = scenarios[name]; if (!scenario) throw new Error(`unknown scenario "${name}"`);
    const preset = (PAPERS as Record<string, Record<string, number>>)[paper]; if (!preset) throw new Error(`unknown paper "${paper}"`);
    const pass = (record: boolean, total: number): { settled: string; steps: number; checksum: string; contacts: string[]; canvas: HTMLCanvasElement } => {
      const m = models[modelName](); m.reset(SHEET, { ...defaults(m), ...preset, ...overrides });
      if (!m.section) throw new Error(`model "${modelName}" has no side view`);
      const canvas = document.createElement('canvas'); canvas.width = FRAME.width * COLS; canvas.height = FRAME.height * ROWS;
      const ctx = canvas.getContext('2d')!, last = scenario.events[scenario.events.length - 1].t, contacts: string[] = [];
      const shots = record ? Array.from({ length: COLS * ROWS }, (_, i) => Math.max(1, Math.round((total * i) / (COLS * ROWS - 1)))) : [];
      let steps = 0;
      for (;;) {
        const t = stepTime(++steps);
        m.step(STEP, pointersAt(scenario.events, t));
        const c = m.section.finger?.contact;
        if (c && contacts[contacts.length - 1] !== c) contacts.push(c);
        for (let k = 0; k < shots.length; k++) if (shots[k] === steps) drawSection(ctx, m.section, SHEET.width, { x: (k % COLS) * FRAME.width, y: Math.floor(k / COLS) * FRAME.height, ...FRAME }, `${Math.round(t)} ms`);
        if ((t >= last && m.settled) || t > last + 5000) break;
      }
      return { settled: m.settled ?? 'unsettled', steps, checksum: checksum(m.mesh.positions), contacts, canvas };
    };
    const first = pass(false, 0), second = pass(true, first.steps); // the first pass only measures how long the gesture runs
    return { settled: second.settled, steps: second.steps, checksum: second.checksum, contacts: second.contacts.join('>') || 'none', png: second.canvas.toDataURL() };
  },
};
declare global { interface Window { side: typeof side } }
window.side = side;
document.title = 'ready';
