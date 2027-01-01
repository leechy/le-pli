// tests/vue: the application in stand/vue-app.ts, made here in the browser, or taken over from a server's markup.
import { createApp, createSSRApp } from 'vue';
import { App } from './vue-app';

const root = document.getElementById('root')!, q = new URLSearchParams(location.search);
const props = { start: Number(q.get('start') ?? 0), title: q.get('title') ?? undefined };
const errors: string[] = (window as unknown as { errors: string[] }).errors = [];
// (Vue speaks of what is wrong, a mismatch with the server's markup included, as warnings.)
for (const kind of ['error', 'warn'] as const) { const say = console[kind].bind(console); console[kind] = (...a: unknown[]) => { const said = a.map(String).join(' '); if (kind === 'error' || /Vue|[Hh]ydrat/.test(said)) errors.push(said.slice(0, 1500)); say(...a); }; }
const app = root.firstChild ? createSSRApp(App, props) : createApp(App, props);
app.config.errorHandler = e => { errors.push(String(e)); };
app.mount(root);
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 400));
document.title = 'ready';
