import { read, write } from './store';

export type Theme = 'auto' | 'light' | 'dark';

export const THEME_KEY = 'le-pli-theme';
const ORDER: readonly Theme[] = ['auto', 'light', 'dark'];

/** The stored theme; anything that is not a theme is 'auto'. */
export function readTheme(): Theme {
  const value = read(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : 'auto';
}

/** Applies and remembers a theme. 'auto' leaves the page to the system setting. */
export function applyTheme(theme: Theme): void {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  write(THEME_KEY, theme);
}

/** auto → light → dark → auto. */
export function nextTheme(theme: Theme): Theme {
  return ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
}
