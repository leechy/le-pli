// <le-pli> for tests/element: six solid-coloured pages. The element is upgraded only after the page has had its
// say, so tests can set properties before `define` (?page=3), start hidden (?hidden) or in single display (?single).
const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff', '#00ffff'];
const params = new URLSearchParams(location.search);
const el = document.getElementById('book') as HTMLElement & Record<string, unknown>;
// Each page: a line of text (30 px type, near the top) and a link under it.
const addPages = () => { for (const c of COLORS) { const p = document.createElement('le-pli-page'); p.style.setProperty('--c', c); p.innerHTML = `<p style="font:30px/40px serif;margin:40px 20px 0">Words on ${c}</p><p style="margin:20px"><a href="#${c.slice(1)}" style="font:30px serif">a link</a></p>`; el.append(p); } };
// ?many=100: that many pages, their colours over and over.
if (params.has('many')) while (COLORS.length < Number(params.get('many'))) COLORS.push(COLORS[COLORS.length - 6]);
if (!params.has('late')) addPages();
// ?var: the first page takes its colour from a custom property set on <le-pli>, not on the page.
if (params.has('var')) { const first = el.firstElementChild as HTMLElement; first.style.removeProperty('--c'); first.className = 'var'; }
// ?layout=flex: the pages' own layout, their content centred; ?layout=block: a plain block, as many style sheets set.
const layout = params.get('layout');
if (layout) { const s = document.createElement('style'); s.textContent = `le-pli-page{display:${layout};flex-direction:column;justify-content:center}`; document.head.append(s); }
// ?rounded: each page has a picture with rounded corners.
if (params.has('rounded')) for (const p of el.children) p.insertAdjacentHTML('beforeend', `<img alt="" style="display:block;margin:20px;width:100px;height:60px;border-radius:12px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='60'%3E%3Crect width='100' height='60' fill='%23888'/%3E%3C/svg%3E">`);
if (params.has('page')) el.page = Number(params.get('page'));
if (params.has('single')) el.display = 'single';
if (params.has('hidden')) el.style.display = 'none';
// ?nested: the book inside another component's shadow root; ?tabwrap: inside an ancestor with a tabindex.
if (params.has('nested')) { const host = document.createElement('div'); document.getElementById('wrap')!.append(host); host.attachShadow({ mode: 'open' }).append(el); }
if (params.has('tabwrap')) document.getElementById('wrap')!.tabIndex = 0;
if (params.has('interaction')) el.setAttribute('interaction', params.get('interaction')!);
if (params.has('tap')) el.setAttribute('tap-to-turn', '');
// ?gutter=none…, ?cover-title=…: these attributes as they are.
for (const name of ['gutter', 'cover-title', 'cover-author', 'cover-color', 'cover-back', 'endpaper', 'cover-inset', 'cover-thickness', 'page-numbers']) if (params.has(name)) el.setAttribute(name, params.get(name)!);
// The tests count from the spine: a closed book lies beside it, but with ?centred.
if (!params.has('centred')) el.setAttribute('closed-position', 'side');
if (params.get('capture') === 'fo') el.backend = 'foreign-object';
const clicks: string[] = [];
document.addEventListener('click', e => { const a = (e.target as Element).closest?.('a'); if (a) { e.preventDefault(); clicks.push(a.getAttribute('href')!); } });
const log: string[] = [];
for (const type of ['turnstart', 'turnend', 'pagechange']) el.addEventListener(type, e => log.push(`${type} ${JSON.stringify((e as CustomEvent).detail)}`));
const children = () => [...el.children].map(c => c.outerHTML.replace(/ drawable=""/g, ''));
const before = children();
const { underPoint } = await import('le-pli');
const { createAutoplay } = await import('le-pli/autoplay');
Object.assign(window, { elTest: { el, log, children, before, addPages, underPoint, clicks, createAutoplay } });
await import('le-pli-element/define');
await customElements.whenDefined('le-pli');
await new Promise(r => setTimeout(r, 300)); // first textures
document.title = 'ready';

export {};
