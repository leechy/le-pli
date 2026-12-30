// The visitor's framework choice. One choice for the whole page: every switch, install command and
// code sample on it follows. Importing this module wires the page once.
import { defaultFramework, frameworks, type Framework } from '../data/frameworks';
import { read, write } from './store';

export const FRAMEWORK_KEY = 'le-pli-framework';
export const FRAMEWORK_EVENT = 'le-pli:framework';

const find = (id: string | null): Framework => frameworks.find((f) => f.id === id) ?? defaultFramework;

let current = find(read(FRAMEWORK_KEY));

export function currentFramework(): Framework {
  return current;
}

function show(): void {
  for (const button of document.querySelectorAll<HTMLElement>('button[data-framework]')) {
    button.setAttribute('aria-pressed', String(button.dataset.framework === current.id));
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-install-command]')) el.textContent = current.install;
  for (const el of document.querySelectorAll<HTMLElement>('[data-code-sample] pre')) el.textContent = current.code;
}

export function selectFramework(id: string): void {
  current = find(id);
  write(FRAMEWORK_KEY, current.id);
  show();
  document.dispatchEvent(new CustomEvent(FRAMEWORK_EVENT, { detail: { id: current.id } }));
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element | null)?.closest<HTMLElement>('button[data-framework]');
  if (button?.dataset.framework) selectFramework(button.dataset.framework);
});
show();
