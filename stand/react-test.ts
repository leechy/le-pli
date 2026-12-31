// tests/react: the application in stand/react-app.ts, made here in the browser, or taken over from a server's markup
// (when the page came with it).
import { createElement } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './react-app';

const root = document.getElementById('root')!, q = new URLSearchParams(location.search);
const props = { start: Number(q.get('start') ?? 0), title: q.get('title') ?? undefined };
const errors: string[] = (window as unknown as { errors: string[] }).errors = [];
const say = console.error.bind(console); console.error = (...a: unknown[]) => { errors.push(a.map(String).join(" ").slice(0, 1500)); say(...a); };
if (root.firstChild) hydrateRoot(root, createElement(App, props), { onRecoverableError: e => errors.push(`recoverable: ${String(e)}`) });
else createRoot(root).render(createElement(App, props));
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 400));
document.title = 'ready';
