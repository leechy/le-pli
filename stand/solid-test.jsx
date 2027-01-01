// tests/solid: the application in stand/solid-app.jsx, made here in the browser, or taken over from a server's markup.
import { hydrate, render } from '@solidjs/web';
import { make } from './solid-app';

const root = document.getElementById('root'), q = new URLSearchParams(location.search);
const props = { start: Number(q.get('start') ?? 0), title: q.get('title') ?? undefined };
const errors = window.errors = [];
for (const kind of ['error', 'warn']) { const say = console[kind].bind(console); console[kind] = (...a) => { const said = a.map(String).join(' '); if (kind === 'error' || /[Ss]olid|[Hh]ydrat/.test(said)) errors.push(said.slice(0, 1500)); say(...a); }; }
addEventListener('error', e => errors.push(String(e.message)));
(root.firstChild ? hydrate : render)(make(props), root);
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 400));
document.title = 'ready';
