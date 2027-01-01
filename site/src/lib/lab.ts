// The lab's state: a paper and, where they differ from that paper's own, a few of its values. It is kept in the
// address (#paper=card&thickness=0.3), so that a link opens the lab as it was left.

export type Values = Record<string, number>;
export interface Slider { key: string; min: number; max: number; step: number }
export interface LabState { paper: string; values: Values }

/** What the address says, as far as it makes sense: an unknown paper or a value out of range is left out. */
export function readState(hash: string, papers: Record<string, Values>, sliders: Slider[], fallback: string): LabState {
  const said = new URLSearchParams(hash.replace(/^#/, ''));
  const name = said.get('paper') ?? '';
  const paper = Object.hasOwn(papers, name) ? name : fallback;
  const values: Values = {};
  for (const s of sliders) {
    const raw = said.get(s.key), v = raw === null || raw.trim() === '' ? NaN : Number(raw);
    values[s.key] = Number.isFinite(v) && v >= s.min && v <= s.max ? v : papers[paper][s.key];
  }
  return { paper, values };
}

/** The values that are not the paper's own. */
export function changed(state: LabState, papers: Record<string, Values>): Values {
  return Object.fromEntries(Object.entries(state.values).filter(([k, v]) => v !== papers[state.paper][k]));
}

/** '' for the lab as it opens; otherwise '#paper=…' and what was changed. */
export function writeState(state: LabState, papers: Record<string, Values>, fallback: string): string {
  const own = changed(state, papers);
  if (state.paper === fallback && !Object.keys(own).length) return '';
  return '#' + [['paper', state.paper], ...Object.entries(own)].map(([k, v]) => `${k}=${v}`).join('&');
}
