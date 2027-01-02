// A small book about le-pli that turns by itself: for a film announcing the library. No controls on the page.
// Space (or R) plays it again from the closed book; ?loop goes round for ever; ?wait=ms holds the cover longer at first.
/// <reference types="vite/client" />
import 'le-pli/define';
import '../lab/fixture/page.css'; // the Literata font faces
import type { LePliElement } from 'le-pli';
import type { Hand } from 'le-pli/core';
import { assetsReady } from './fixture';

const CSS = `
.pr{box-sizing:border-box;padding:3.4em 3.4em 3em;color:#2a2622;background:#fbf6ea;font-family:Literata,serif;line-height:1.5;overflow:hidden;position:relative;display:flex;flex-direction:column;justify-content:center}
.pr h2{font-size:2.15em;line-height:1.1;margin:0 0 .7em;color:#3a2a1e;letter-spacing:-.01em}
.pr p{margin:0 0 .9em;font-size:1.12em}
.pr em{color:#8a2b1d}
.pr .kick{font-size:.72em;letter-spacing:.16em;text-transform:uppercase;color:#9a8a72;margin:0 0 1.6em}
.pr .num{position:absolute;bottom:1.5em;font-size:.8em;color:#9a8a72}
.pr.l .num{left:3.4em}.pr.r .num{right:3.4em}
.pr .grow{flex:1}
.pr.mid{justify-content:center}
.pr.title{justify-content:center;text-align:center}
.pr.title h1{font-size:4.2em;line-height:1;margin:0 0 .25em;color:#3a2a1e;letter-spacing:-.02em}
.pr.title p{font-style:italic;color:#7a6a55;font-size:1.25em}
.pr.title .rule{width:3em;height:1px;background:#c9a35e;margin:1.6em auto}
.pr.title small{font-size:.8em;letter-spacing:.14em;text-transform:uppercase;color:#9a8a72}
.pr pre{margin:.2em 0 1.2em;padding:1.2em 1.2em;background:#2b2622;color:#eadfca;border-radius:.5em;font:0.74em/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre;overflow:hidden}
.pr pre .t{color:#e8a867}.pr pre .a{color:#9fc1a0}.pr pre .s{color:#e6d08a}.pr pre .c{color:#8d8374}
.pr code.in{font:0.9em ui-monospace,SFMono-Regular,Menlo,monospace;background:#efe4cc;padding:.1em .4em;border-radius:.3em}
.pr ul{list-style:none;margin:0 0 1em;padding:0;font-size:1.12em}
.pr li{padding:.32em 0;border-bottom:1px solid #e3d6b8;display:flex;justify-content:space-between;gap:1em}
.pr li span{color:#9a8a72;font-style:italic}
.pr.big{justify-content:center}
.pr.big h2{font-size:3em;margin:0}
.pr.big p{font-size:1.3em;font-style:italic;color:#7a6a55;margin:.8em 0 0}
.pr.last{justify-content:center;text-align:center}
.pr.last h2{font-size:1.5em;font-style:italic;font-weight:400;color:#7a6a55;margin:0 0 1.6em}
.pr.last .url{font-size:2em;font-weight:700;color:#3a2a1e;margin:0 0 .25em;letter-spacing:-.01em}
.pr.last .repo{font-size:1.15em;color:#8a2b1d;margin:0 0 2.2em}
.pr.last .npm{font:1.05em ui-monospace,SFMono-Regular,Menlo,monospace;background:#2b2622;color:#eadfca;border-radius:.45em;padding:.6em 1.1em;align-self:center;margin:0}
.pr.cover{background:#7a2e2a repeating-linear-gradient(0deg,rgba(255,255,255,.03) 0 1px,transparent 1px 3px);color:#f0d9a6;align-items:center;justify-content:center;text-align:center;box-shadow:inset 0 0 0 1em #742a27,inset 0 0 0 1.12em #d3ab63}
.pr.cover h1{font-size:5.4em;line-height:1;margin:0 0 .2em;letter-spacing:-.02em;color:#f0d9a6}
.pr.cover p{font-style:italic;color:#e0c490;font-size:1.3em;margin:0}
.pr.cover .rule{width:3.5em;height:1px;background:#d3ab63;margin:1.8em auto}
.pr.cover small{font-size:.78em;letter-spacing:.2em;text-transform:uppercase;color:#d3ab63}
.pr.cover.back p{font-style:normal;font-size:2.6em;font-weight:700;color:#f0d9a6}
.pr.cover.back small{display:block;margin-top:.9em;letter-spacing:.06em;text-transform:none;font-size:1.25em}
.pr.endpaper{border:var(--le-pli-inset,0) solid #7a2e2a;background:#e2cfa6 repeating-linear-gradient(45deg,rgba(122,46,42,.13) 0 .5em,transparent .5em 1.6em)}
.pr.endpaper.l{border-right:0}.pr.endpaper.r{border-left:0}
`;

const code = (s: string): string => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/(&lt;\/?)([\w-]+)/g, '$1<span class=t>$2</span>')
  .replace(/ ([\w-]+)=("[^"]*")/g, ' <span class=a>$1</span>=<span class=s>$2</span>')
  .replace(/('le-pli\/define')/g, '<span class=s>$1</span>');

const SNIPPET = `<le-pli cover-title="My book">
  <le-pli-page>Any HTML</le-pli-page>
  <le-pli-page>…and more</le-pli-page>
</le-pli>

<script type="module">
  import 'le-pli/define';
</script>`;

// The text pages, in order: the first is a right-hand page. An even number of them.
const PAGES: Array<[className: string, html: string]> = [
  ['title', `<h1>le-pli</h1><p>the page-flipping component</p><div class=rule></div><small>a library for the web</small>`],
  ['', `<p class=kick>Chapter one</p><h2>It is not an animation.</h2><p>It is a sheet of paper. It bends <em>where you take it</em> and the way you pull it.</p><p>Let go, and it decides for itself which side to fall on.</p>`],
  ['', `<p class=kick>Chapter two</p><h2>Take it by a corner.</h2><p>Or by the edge. Slowly, or with a snap.</p><p>The same leaf, the same hand, a different gesture — and so a different turn. <em>Never the same twice.</em></p>`],
  ['', `<p class=kick>Chapter three</p><h2>Still a web page.</h2><p>Every page is ordinary HTML. At rest it is plain DOM: text can be selected, links followed, buttons pressed.</p><p>No screenshots. No PDFs. No <em>&lt;canvas&gt;</em> full of dead pixels.</p>`],
  ['', `<p class=kick>The whole manual</p>${'<pre>' + code(SNIPPET) + '</pre>'}<p>That is it. One element, your pages inside.</p>`],
  ['', `<p class=kick>Chapter four</p><h2>Bring your framework.</h2><ul><li>Web component <span>le-pli</span></li><li>React <span>le-pli/react</span></li><li>Vue <span>le-pli/vue</span></li><li>Svelte <span>le-pli/svelte</span></li><li>Solid <span>le-pli/solid</span></li></ul><p>One package. <code class=in>npm i le-pli</code></p>`],
  ['', `<p class=kick>Chapter five</p><h2>Five kinds of paper.</h2><p>Newspaper sags. Card stands up. A hard cover does not bend at all.</p><p>Each leaf casts its shadow on the page below — and a little on <em>itself</em>.</p>`],
  ['big', `<h2>Lost your place?</h2><p>The beginning is never far.</p>`],
  ['big', `<h2>Riffle.</h2><p>There and back again.</p>`],
  ['last', `<h2>Now turn your own pages.</h2><p class=url>le-pli.dev</p><p class=repo>github.com/leechy/le-pli</p><p class=npm>npm i le-pli</p>`],
];

const el = document.querySelector('le-pli') as LePliElement;
document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
const add = (className: string, html: string, attr?: 'cover' | 'pasted'): void => {
  const p = document.createElement('le-pli-page'); p.className = `pr ${className}`; p.lang = 'en'; p.innerHTML = html;
  if (attr) p.setAttribute(attr, '');
  el.append(p);
};
add('cover', `<h1>le-pli</h1><p>the page-flipping component</p><div class=rule></div><small>open me</small>`, 'cover');
add('endpaper l', '', 'pasted');
PAGES.forEach(([c, html], i) => add(`${i % 2 ? 'l' : 'r'} ${c}`, html + (i > 0 && i < PAGES.length - 1 ? `<div class=num>${i + 1}</div>` : '')));
add('endpaper r', '', 'pasted');
add('cover back', `<p>le-pli.dev</p><small>github.com/leechy/le-pli</small>`, 'cover');

el.perspective = 0.4;
// Room round the book, for a lifted leaf and the table to be seen (the component takes px).
const room = (): void => el.setAttribute('room', `${Math.round(innerHeight * 0.1)}px ${Math.round(innerWidth * 0.06)}px`);
room(); addEventListener('resize', room);
el.interaction = 'turn';
const pages = [...el.children] as HTMLElement[];
new ResizeObserver(([entry]) => { const w = entry.borderBoxSize[0].inlineSize; if (w > 0) for (const p of pages) p.style.fontSize = `${(16 * w) / 460}px`; }).observe(pages[0]);

// The film. Every step waits for the one before: a turn has ended when the book says it is not turning.
const params = new URLSearchParams(location.search);
let take = 0;
const FIRST = 2, RIFFLE = FIRST + PAGES.length - 2; // the title page; the page the book is riffled from, and back to

async function play(): Promise<void> {
  const mine = ++take, on = (): boolean => mine === take;
  const rest = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
  const still = async (): Promise<void> => { await rest(80); while (el.turning && on()) await rest(50); };
  const next = async (hand: Hand, read: number): Promise<void> => { if (!on()) return; el.next(hand); await still(); await rest(read); };
  const prev = async (hand: Hand, read: number): Promise<void> => { if (!on()) return; el.prev(hand); await still(); await rest(read); };
  const jump = async (page: number, read: number): Promise<void> => { if (!on()) return; el.goToPage(page); await still(); await rest(read); };

  do {
    if (el.page !== 0) { el.page = 0; await still(); }
    await rest(Number(params.get('wait')) || 2500);
    await next({ finger: { x: 0.92, y: 0.55 }, drift: 0.05, speed: 0.32 }, 2200);                 // the cover, unhurried
    await next({ finger: { x: 0.96, y: 0.95 }, drift: -0.22, speed: 0.4 }, 4200);                  // by the lower corner, upwards
    await next({ finger: { x: 0.97, y: 0.06 }, drift: 0.75, speed: 0.42 }, 5200);                  // by the upper corner, steeply down
    await next({ finger: { x: 0.6, y: 0.62 }, drift: 0.2, speed: 0.34, pause: 650 }, 4200);        // from the middle, stopping halfway
    await prev({ finger: { x: 0.9, y: 0.8 }, drift: -0.1, speed: 1.1 }, 500);                      // a quick look back…
    await next({ finger: { x: 0.9, y: 0.3 }, drift: 0.35, speed: 1.25 }, 1800);                    // …and a snap forward
    await next({ finger: { x: 0.85, y: 0.5 }, drift: 0.15, speed: 0.5 }, 2600);                    // "Lost your place? / Riffle."
    await jump(0, 1300);                                                                           // all the way to the closed book
    await jump(RIFFLE, 2200);                                                                      // and back to where it was
    await next({ finger: { x: 0.95, y: 0.88 }, drift: -0.18, speed: 0.36 }, 6000);                 // the addresses
    await next({ finger: { x: 0.9, y: 0.5 }, drift: 0.05, speed: 0.3 }, 4500);                     // closed, the back cover
  } while (params.has('loop') && on());
}

addEventListener('keydown', e => { if (e.code === 'Space' || e.code === 'KeyR') { e.preventDefault(); void play(); } });
void customElements.whenDefined('le-pli').then(() => assetsReady(el)).then(play);
