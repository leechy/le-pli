// <le-pli> for tests/element: six solid-coloured pages. The element is upgraded only after the page has had its
// say, so tests can set properties before `define` (?page=3), start hidden (?hidden) or in single display (?single).
const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
const params = new URLSearchParams(location.search);
const el = document.getElementById('book') as HTMLElement & Record<string, unknown>;
const addPages = () => { for (const c of COLORS) { const p = document.createElement('le-pli-page'); p.style.setProperty('--c', c); p.innerHTML = `<p>${c}</p>`; el.append(p); } };
if (!params.has('late')) addPages();
// ?var: the first page takes its colour from a custom property set on <le-pli>, not on the page.
if (params.has('var')) { const first = el.firstElementChild as HTMLElement; first.style.removeProperty('--c'); first.className = 'var'; }
if (params.has('page')) el.page = Number(params.get('page'));
if (params.has('single')) el.display = 'single';
if (params.has('hidden')) el.style.display = 'none';
const log: string[] = [];
for (const type of ['turnstart', 'turnend', 'pagechange']) el.addEventListener(type, e => log.push(`${type} ${JSON.stringify((e as CustomEvent).detail)}`));
const children = () => [...el.children].map(c => c.outerHTML.replace(/ drawable=""/g, ''));
const before = children();
const { underPoint } = await import('le-pli');
Object.assign(window, { elTest: { el, log, children, before, addPages, underPoint } });
await import('le-pli-element/define');
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 300)); // first textures
document.title = 'ready';

export {};
