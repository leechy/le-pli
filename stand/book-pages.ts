// Pages of a small made-up book for the book stand: two chapters, running heads, page numbers on the outer corner.
// Every size is in em and the page's font size follows its width, so a smaller page is the same page scaled down.
/// <reference types="vite/client" />
import '../lab/fixture/page.css'; // the Literata font faces
import picUrl from '../lab/fixture/pic.svg';

const CSS = `
.bk{box-sizing:border-box;padding:2.6em 3em 3em;color:#2a2622;font-family:Literata,serif;line-height:1.5;overflow:hidden;position:relative}
.bk.r{background:linear-gradient(90deg,#e6dcc6,#fbf6ea 9%,#fbf6ea)}
.bk.l{background:linear-gradient(270deg,#e6dcc6,#fbf6ea 9%,#fbf6ea)}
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
.bk.endpaper{background:#d8c7a4 repeating-linear-gradient(45deg,rgba(90,60,30,.12) 0 .5em,transparent .5em 1.6em)}
`;

const TEXT = [
  'Книга начинается не с первой строки, а с того, как она открывается. Корешок держит листы, а каждый лист живёт своей жизнью: его можно приподнять, подержать на весу и отпустить, и он сам решит, куда ему лечь.',
  'Бумага помнит, как её сделали. Волокна вытянуты вдоль листа, поэтому вдоль он гнётся охотнее, чем поперёк. Тонкий газетный лист провисает под собственным весом, плотная открытка стоит почти колом.',
  'Палец, который переворачивает страницу, почти не давит. Он скорее подталкивает край, ловит момент, когда лист сам начинает падать, и уходит вверх, чтобы не мешать. Всё остальное делают вес и упругость.',
  'Если тянуть угол по диагонали, сгиб ложится наискосок, и страница на миг превращается в конус. У корешка она остаётся плоской, а у края закручивается тем сильнее, чем резче движение.',
  'Медленный жест даёт плавную дугу, быстрый — рывок и хлопок. Хорошая модель листа должна различать их сама, без подсказок: тот же лист, та же рука, разная скорость, и потому разный результат.',
  'Глаз прощает многое, но не прощает дерево. Страница, которая поворачивается вокруг корешка целиком, как дверца шкафа, выдаёт себя сразу, даже если тени и блики нарисованы безупречно.',
  'Поэтому мы считаем не картинку, а сам лист: цепочку коротких звеньев, каждое из которых гнётся, но не растягивается. Картинка страницы просто натянута на эту цепочку, как бумага на каркас.',
  'Перелистывать назад приходится не реже, чем вперёд. Рука тянется к левой странице, берёт её за край и несёт вправо. Движение то же самое, только в зеркале, и лист должен вести себя так же честно.',
  'В разворот помещаются две страницы, и обе видны одновременно. Пока одна поднимается, под ней уже проступает следующая, а оборот поднятого листа становится новой левой страницей.',
  'Хорошо свёрстанная страница не замечает, что её показывают на экране. Шрифт, поля, колонтитулы и номер в углу остаются на своих местах, как бы сильно ни выгибался лист.',
  'Остаётся проверить всё это на настоящем пальце. Таблицы и формулы здесь бессильны: только рука скажет, тянется ли страница за ней или упрямо отстаёт.',
  'На этом книга кончается, но лист можно перевернуть обратно и пройти весь путь ещё раз — так, как читатель возвращается к понравившемуся месту.',
];

/** A side of a leaf: a text page (`number`), or the cover and its endpaper (`number` 0). */
export interface BookPage { el: HTMLElement; number: number }

/**
 * Builds a hard-bound book as <le-pli-page> children of `host` (covers with paper="hard"): the front cover and its endpaper, `count` text pages (count even; page 1 is a
 * right-hand page), the back endpaper and the back cover. The first and the last leaf are the covers.
 */
export function makeBook(host: Element, count: number): BookPage[] {
  if (!document.getElementById('bk-style')) {
    const s = document.createElement('style'); s.id = 'bk-style'; s.textContent = CSS; document.head.append(s);
  }
  const pages: BookPage[] = [];
  const add = (className: string, html: string, number = 0, paper?: string): void => {
    const el = document.createElement('le-pli-page'); el.className = `bk ${className}`; el.innerHTML = html;
    if (paper) el.setAttribute('paper', paper);
    host.append(el); pages.push({ el, number });
  };
  add('cover', '<h1>Лист и рука</h1><p>опыт о перелистывании</p>', 0, 'hard');
  add('endpaper l', '');
  for (let n = 1; n <= count; n++) add(`${n % 2 ? 'r' : 'l'}${n === 1 ? ' title' : n === count ? ' end' : ''}`, content(n, count), n);
  add('endpaper r', '');
  add('cover', '<p>le-pli</p>', 0, 'hard');
  return pages;
}

function content(n: number, count: number): string {
  const t = (i: number): string => TEXT[i % TEXT.length];
  const num = `<div class=num>${n}</div>`;
  if (n === 1) return `<div style="flex:1"></div><h1>Лист и рука</h1><p class=sub style="text-indent:0">опыт о перелистывании</p><div style="flex:1.4"></div>`;
  if (n === count) return `<p>Конец</p>`;
  const head = `<div class=head>${n % 2 ? 'Глава ' + (n < count / 2 ? 'первая' : 'вторая') : 'Лист и рука'}</div>`;
  const i = n * 3;
  if (n === 2 || n === Math.floor(count / 2) + 1) {
    const chapter = n === 2 ? 'Глава первая. Бумага' : 'Глава вторая. Жест';
    return `${head}<h1>${chapter}</h1><p class=sub style="text-indent:0">в которой страница учится падать сама</p><p class=first>${t(i)}</p><p>${t(i + 1)}</p>${num}`;
  }
  if (n % 4 === 0) {
    return `${head}<p>${t(i)}</p><figure><img src="${picUrl}" alt=""><figcaption>Рис. ${n / 4}. Лист на воображаемом цилиндре</figcaption></figure><p>${t(i + 1)}</p>${num}`;
  }
  return `${head}<p>${t(i)}</p><p>${t(i + 1)}</p><p>${t(i + 2)}</p><p>${t(i + 3)}</p>${num}`;
}

/** The type scales with the page's width: 16 px at 600 px. */
export function scaleType(el: HTMLElement, width: number): void {
  el.style.fontSize = `${(16 * width) / 600}px`;
}
