// Pages of a small made-up book for the book stand: two chapters, running heads, page numbers on the outer corner.
// Every size is in em and the page's font size follows its width, so a smaller page is the same page scaled down.
/// <reference types="vite/client" />
import '../lab/fixture/page.css'; // the Literata font faces
import picUrl from '../lab/fixture/pic.svg';

const CSS = `
.bk{box-sizing:border-box;padding:2.6em 3em 3em;color:#2a2622;font-family:Literata,serif;line-height:1.5;overflow:hidden;position:relative}
.bk{background:#fbf6ea}
.bk .head{font-size:.72em;letter-spacing:.12em;text-transform:uppercase;color:#9a8a72;border-bottom:1px solid #d8c9aa;padding-bottom:.5em;margin-bottom:1.4em}
.bk.r .head{text-align:right}
.bk h1{font-size:1.7em;line-height:1.15;margin:2.4em 0 .2em;color:#3a2a1e}
.bk .sub{font-style:italic;color:#7a6a55;margin:0 0 1.6em}
.bk p{margin:0;text-align:justify;hyphens:auto;text-indent:1.4em}
.bk p.first{text-indent:0}
.bk p.first::first-letter{float:left;font-size:3.6em;line-height:.85;padding:.07em .14em 0 0;font-weight:700;color:#8a2b1d}
.bk figure{margin:1em 0;text-align:center}
.bk figure img{width:55%;border-radius:.4em;box-shadow:0 .2em .6em rgba(0,0,0,.3)}
.bk figcaption{font-size:.7em;color:#7a6a55;margin-top:.4em}
.bk .num{position:absolute;bottom:1.4em;font-size:.8em;color:#7a6a55}
.bk.r .num{right:3.6em}
.bk.l .num{left:3.6em}
.bk.title{display:flex;flex-direction:column;justify-content:center;text-align:center}
.bk.title h1{font-size:2.4em;margin:0 0 .4em}
.bk.title p{text-align:center}
.bk.end{display:flex;align-items:center;justify-content:center;color:#9a8a72;font-style:italic}
.bk.cover{background:#26364f repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 3px);color:#e8c98a;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;box-shadow:inset 0 0 0 .9em #22324a,inset 0 0 0 1.05em #c9a35e}
.bk.cover h1{color:#e8c98a;font-size:2.6em;margin:0 0 .3em}
.bk.cover p{text-align:center;text-indent:0;font-style:italic;color:#c9b38a}
.marbled{background:radial-gradient(circle at 20% 30%,#c98b6b 0 6%,transparent 7%) 0 0/5em 4em,radial-gradient(circle at 70% 60%,#e9c46a 0 9%,transparent 10%) 0 0/4em 5em,#d9b48c}
.bk.endpaper{border:var(--le-pli-inset,0) solid #26364f;background:#d8c7a4 repeating-linear-gradient(45deg,rgba(90,60,30,.12) 0 .5em,transparent .5em 1.6em)}
.bk.endpaper.l{border-right:0}.bk.endpaper.r{border-left:0}
`;

const TEXT = [
  'A book does not begin with its first line but with the way it opens. The spine holds the leaves, and each leaf has a life of its own: you can lift it, hold it in the air and let it go, and it will decide for itself where to lie.',
  'Paper remembers how it was made. Its fibres run along the sheet, so it bends more willingly one way than the other. A thin newspaper leaf sags under its own weight; a stiff card stands almost upright.',
  'The finger that turns a page hardly presses at all. It nudges the edge, waits for the moment the leaf starts to fall by itself, and lifts away so as not to be in the way. Weight and springiness do the rest.',
  'Pull a corner diagonally and the fold lies at a slant; for an instant the page becomes a cone. By the spine it stays flat, while at the edge it curls the more, the sharper the movement.',
  'A slow gesture makes a gentle arc, a quick one a snap and a flap. A good model of a sheet should tell them apart on its own: the same leaf, the same hand, a different speed, and so a different result.',
  'The eye forgives a lot, but not wood. A page that swings about the spine in one piece, like a cupboard door, gives itself away at once, however well its shadows and highlights are drawn.',
  'So we compute not a picture but the sheet itself: a chain of short links, each of which bends but never stretches. The picture of the page is simply drawn over that chain, like paper over a frame.',
  'Turning back happens as often as turning forward. The hand reaches for the left page, takes it by the edge and carries it to the right. The same movement in a mirror, and the leaf should behave just as honestly.',
  'A spread holds two pages, both in view at once. While one rises, the next shows through beneath it, and the back of the lifted leaf becomes the new left-hand page.',
  'A well-set page does not notice it is being shown on a screen. Type, margins, running heads and the number in the corner stay where they are, however far the leaf may bend.',
  'All of it remains to be tried with a real finger. Tables and formulas are of no help here: only the hand can tell whether the page follows it or stubbornly lags behind.',
  'This is where the book ends, but the leaf can be turned back and the whole way walked again, as a reader returns to a passage they liked.',
];

// The body is English; titles and headings are French, after the library's name.
const TITLE = 'La feuille et la main', SUBTITLE = 'essai sur la page qui tourne';

/** A side of a leaf: a text page (`number`), or the cover and its endpaper (`number` 0). */
export interface BookPage { el: HTMLElement; number: number }

/**
 * Builds a hard-bound book as <le-pli-page> children of `host` (covers marked `cover`, the endpapers `pasted` to them): the front cover and its endpaper, `count` text pages (count even; page 1 is a
 * right-hand page), the back endpaper and the back cover. The first and the last leaf are the covers.
 */
export function makeBook(host: Element, count: number): BookPage[] {
  if (!document.getElementById('bk-style')) {
    const s = document.createElement('style'); s.id = 'bk-style'; s.textContent = CSS; document.head.append(s);
  }
  const pages: BookPage[] = [];
  const add = (className: string, html: string, number = 0, cover = false): void => {
    const el = document.createElement('le-pli-page'); el.className = `bk ${className}`; el.lang = 'en'; el.innerHTML = html;
    if (cover) el.setAttribute('cover', '');
    if (className.startsWith('endpaper')) el.setAttribute('pasted', '');
    host.append(el); pages.push({ el, number });
  };
  add('cover', `<h1 lang=fr>${TITLE}</h1><p lang=fr>${SUBTITLE}</p>`, 0, true);
  add('endpaper l', '');
  for (let n = 1; n <= count; n++) add(`${n % 2 ? 'r' : 'l'}${n === 1 ? ' title' : n === count ? ' end' : ''}`, content(n, count), n);
  add('endpaper r', '');
  add('cover', '<p>le-pli</p>', 0, true);
  return pages;
}

function content(n: number, count: number): string {
  const t = (i: number): string => TEXT[i % TEXT.length];
  const num = `<div class=num>${n}</div>`;
  if (n === 1) return `<div style="flex:1"></div><h1 lang=fr>${TITLE}</h1><p class=sub lang=fr style="text-indent:0">${SUBTITLE}</p><div style="flex:1.4"></div>`;
  if (n === count) return `<p lang=fr>Fin</p>`;
  const head = `<div class=head lang=fr>${n % 2 ? (n < count / 2 ? 'Chapitre premier' : 'Chapitre deux') : TITLE}</div>`;
  const i = n * 3;
  if (n === 2 || n === Math.floor(count / 2) + 1) {
    const chapter = n === 2 ? 'Chapitre premier. Le papier' : 'Chapitre deux. Le geste';
    return `${head}<h1 lang=fr>${chapter}</h1><p class=sub lang=fr style="text-indent:0">où la page apprend à tomber d’elle-même</p><p class=first>${t(i)}</p><p>${t(i + 1)}</p>${num}`;
  }
  if (n % 4 === 0) {
    return `${head}<p>${t(i)}</p><figure><img src="${picUrl}" alt=""><figcaption>Fig. ${n / 4}. A sheet on an imaginary cylinder</figcaption></figure><p>${t(i + 1)}</p>${num}`;
  }
  return `${head}<p>${t(i)}</p><p>${t(i + 1)}</p><p>${t(i + 2)}</p><p>${t(i + 3)}</p>${num}`;
}

/** The type scales with the page's width: 16 px at 600 px. */
export function scaleType(el: HTMLElement, width: number): void {
  el.style.fontSize = `${(16 * width) / 600}px`;
}
