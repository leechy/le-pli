// tests/svelte: the application in stand/svelte-app.svelte, made here in the browser, or taken over from a server's markup.
import { hydrate, mount } from 'svelte';
import App from './svelte-app.svelte';

const root = document.getElementById('root')!, q = new URLSearchParams(location.search);
const props = { start: Number(q.get('start') ?? 0), title: q.get('title') ?? undefined };
const errors: string[] = (window as unknown as { errors: string[] }).errors = [];
// (Svelte speaks of a mismatch with the server's markup as a warning.)
for (const kind of ['error', 'warn'] as const) { const say = console[kind].bind(console); console[kind] = (...a: unknown[]) => { const said = a.map(String).join(' '); if (kind === 'error' || /svelte|[Hh]ydrat/.test(said)) errors.push(said.slice(0, 1500)); say(...a); }; }
(root.firstChild ? hydrate : mount)(App, { target: root, props });
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 400));
document.title = 'ready';
