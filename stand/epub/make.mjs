// node stand/epub/make.mjs: writes stand/epub/sample.epub, the book of the EPUB stand. The text is le-pli's own; the font in
// it is Literata (SIL Open Font License, its text goes into the book), so the file may be passed on freely.
// The tests make their own books with `epub()`.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

/** A ZIP of [name, content] pairs, in their order; the same input gives the same bytes. */
export function zip(files) {
  const parts = [], directory = []; let at = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content), stored = name === 'mimetype', body = stored ? data : deflateRawSync(data), label = Buffer.from(name);
    const common = Buffer.alloc(26); // from "version needed" to the length of the extra field
    common.writeUInt16LE(20, 0); common.writeUInt16LE(0x800, 2); common.writeUInt16LE(stored ? 0 : 8, 4); common.writeUInt32LE(0x5a210000, 6);
    common.writeUInt32LE(crc32(data), 10); common.writeUInt32LE(body.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(label.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, label]));
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), common, label, body]);
    parts.push(local); at += local.length;
  }
  const list = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}

const TYPES = { xhtml: 'application/xhtml+xml', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', js: 'text/javascript', txt: 'text/plain' };
/**
 * An EPUB 3. `chapters`: { id, title, body, linear?, properties?, head?, raw? } (`raw`: the whole file); `files`: { name: content }
 * beside them. `metadata`: further XML; `lang`, `dir`.
 */
export function epub({ title, chapters, files = {}, metadata = '', lang = 'en', dir = '' }) {
  const page = c => c.raw ?? `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${c.title}</title>${files['style.css'] === undefined ? '' : '<link rel="stylesheet" href="style.css"/>'}${c.head ?? ''}</head><body>${c.body}</body></html>`;
  const items = [...chapters.map(c => `<item id="${c.id}" href="${c.id}.xhtml" media-type="${TYPES.xhtml}"/>`), ...Object.keys(files).map((f, i) => `<item id="f${i}" href="${f}" media-type="${TYPES[f.split('.').pop()]}"/>`)];
  return zip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['OEBPS/book.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">le-pli-${title}</dc:identifier><dc:title>${title}</dc:title><dc:language>${lang}</dc:language><meta property="dcterms:modified">2026-12-30T00:00:00Z</meta>${metadata}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="${TYPES.xhtml}" properties="nav"/>${items.join('')}</manifest><spine${dir ? ` page-progression-direction="${dir}"` : ''}>${chapters.map(c => `<itemref idref="${c.id}"${c.linear ? ` linear="${c.linear}"` : ''}${c.properties ? ` properties="${c.properties}"` : ''}/>`).join('')}</spine></package>`],
    ['OEBPS/nav.xhtml', `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol>${chapters.map(c => `<li><a href="${c.id}.xhtml">${c.title}</a>${c.sub ? `<ol>${c.sub.map(([id, label]) => `<li><a href="${c.id}.xhtml#${id}">${label}</a></li>`).join('')}</ol>` : ''}</li>`).join('')}</ol></nav></body></html>`],
    ...chapters.map(c => [`OEBPS/${c.id}.xhtml`, page(c)]),
    ...Object.entries(files).map(([name, content]) => [`OEBPS/${name}`, content]),
  ]);
}

const CSS = `@font-face { font-family: "Literata"; src: url("literata.woff2") format("woff2"); }
@font-face { font-family: "Literata"; font-style: italic; src: url("literata-italic.woff2") format("woff2"); }
body { font-family: "Literata", serif; line-height: 1.5; color: #2a2622; }
h1 { font-size: 1.5em; line-height: 1.2; font-weight: normal; margin: 3em 0 1.6em; color: #8a2b1d; }
h2 { font-size: 1.1em; font-weight: normal; font-style: italic; margin: 1.4em 0 .7em; page-break-after: avoid; }
p { margin: 0; text-align: justify; text-indent: 1.4em; -epub-hyphens: auto; }
h1 + p, h2 + p { text-indent: 0; }
p.first::first-letter { float: left; font-size: 3.4em; line-height: .85; padding: .06em .1em 0 0; color: #8a2b1d; }
a { color: #26548a; }
figure { margin: 1.2em 0; text-align: center; page-break-inside: avoid; }
figure img { width: 60%; border-radius: .4em; }
figcaption { font-size: .8em; color: #7a6a55; margin-top: .4em; }
blockquote { margin: 1em 1.6em; font-style: italic; }
blockquote p { text-indent: 0; }
.title { text-align: center; margin-top: 5em; }
.title h1 { font-size: 2em; margin: 0 0 .4em; }
.title p { text-align: center; text-indent: 0; font-style: italic; color: #7a6a55; }
`;
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="180" viewBox="0 0 340 180"><rect width="340" height="180" fill="#e9dfc8"/><path d="M170 150H30V140H170" fill="#cbb98f"/><path d="M170 150H310V140H170" fill="#cbb98f"/><path d="M170 140C172 80 196 44 250 40" fill="none" stroke="#8a2b1d" stroke-width="5" stroke-linecap="round"/><circle cx="256" cy="34" r="10" fill="none" stroke="#26548a" stroke-width="3" stroke-dasharray="5 4"/></svg>`;

const p = (text, attributes = '') => `<p${attributes}>${text}</p>`;
const paragraphs = list => list.map((t, i) => (t.startsWith('<') ? t : p(t, i ? '' : ' class="first"'))).join('\n');
const LEAF = [
  'Take any book off the shelf and let it fall open. It chooses the place itself: where it was last left face down, where a letter was once kept between the pages, where the glue has given a little. A book has habits, and its leaves have learned them.',
  'A leaf is a modest machine. It has one hinge, which it shares with all the others, and three free sides. Everything it will ever do follows from this. It cannot stretch, it cannot shrink, and it will not be hurried without complaining of it aloud.',
  'Hold it by the lower corner, near the edge, and lift. For a moment nothing seems to happen: the corner rises, the middle waits. Then the news reaches the spine, the whole sheet understands that it is leaving, and it goes.',
  '<h2 id="grain">The grain</h2>',
  'Paper remembers the machine it was made on. The fibres lie along the way it ran, like logs on a river, and the sheet bends easily around them and unwillingly across. A printer who cares lays the grain along the spine; you will never notice when it was done, and always when it was not.',
  'You can find it out without a microscope. Bend the sheet one way, then the other, gently, without a crease, and one of the two will push back. Or tear it: along the grain the tear runs straight, across it wanders off like a child sent to the shop.',
  'Damp makes the fibres swell, though only in their thickness. So a page left near a window in autumn curls about its grain, always the same way, and flattens again when the stove is lit.',
  '<figure id="picture"><img src="leaf.svg" alt="A leaf rising from an open book"/><figcaption>A leaf on its way, seen from below the page</figcaption></figure>',
  'There is a weight, too, in every sense. Eighty grams to the square metre is a letter; fifty is a dictionary; three hundred is an invitation one is not sure about. The heavier the leaf, the more of the turn it does by itself, once it has made up its mind.',
  'Which it does somewhere just past the top. Before it, the hand carries the leaf; after it, the leaf carries on alone, and the hand is only there out of politeness.',
];
const HAND = [
  'Nobody is taught to turn a page. We are shown letters, one by one, with an animal for each; but the page is simply turned, by somebody large, over our heads, and we take it for a kind of weather.',
  'Then one day we do it ourselves, and it tears. It is a serious moment. The hand learns there and then that paper is held not by strength but by agreement.',
  'Look at people reading on a train. One slides a thumb down the margin long before the last line, and holds the next leaf ready like a coat. Another reads to the very end, stops, and turns as one turns round at a noise. A third licks a finger, and is forgiven, because the book is their own.',
  '<h2 id="slow">Slowly</h2>',
  'A slow hand makes a wide, quiet arc. The air has time to get out of the way, and the leaf comes down as a tablecloth does, the far edge last. It makes a sound only at the very end, and a small one.',
  'It is worth doing once on purpose. Take a page by its edge and move it so slowly that you can stop at any point; and stop. The leaf stands there, bent, neither here nor there, showing half of what was and half of what will be. Nothing else in the house can do that.',
  '<h2 id="fast">Quickly</h2>',
  'A quick hand is another matter. The edge sets off before the middle has heard of it, the sheet cracks like a small sail, and it lands with a slap, sometimes bringing a neighbour along. Two pages at once: every reader knows the sentence that then makes no sense, and how long one goes on believing in it.',
  '<blockquote><p>He read on for a page and a half before he saw that the lady in the garden and the lady on the ship could not be the same.</p></blockquote>',
  'So the hand goes back for the page it missed, and going back is a craft of its own. The left side is thinner at the beginning of a book and thicker at its end; the thumb has to guess. As was said in <a href="leaf.xhtml#grain">the part about the grain</a>, the paper helps, if it was laid the right way.',
  'And there is the hand that does not turn at all. It lies on the page, flat, while its owner looks out of the window. The leaf waits. It is very good at it.',
];
const SCREEN = [
  'A screen has no leaves. It has light, a great deal of it, and an endless patience for being told what to show. If it shows a page that turns, it is because somebody asked for it, point by point.',
  'The easy way is to ask for a door. A flat page swings about the spine, a shadow is painted beside it, and for a second it looks right; then the eye, which has turned some hundred thousand pages in its life, says no, and cannot say why.',
  'The other way is to ask for paper. A row of short links that may bend but may not stretch; a weight for each of them; a finger that touches one and not the rest. Then nothing has to be drawn but what comes of it, and what comes of it is a page.',
  '<h2 id="words">The words on it</h2>',
  'But a page is not there to be turned. It is there to be read, and the words on it have a life that the paper does not know about. They can be chosen with a finger and carried away; they can lead elsewhere, as <a href="hand.xhtml#slow">these</a> lead back to the slow hand, and <a href="leaf.xhtml#picture">these</a> to a picture.',
  'They can also be made larger. This is something no paper has ever managed: the reader asks, and the whole book is set again, every line of it, with other words at the ends of the pages, and other pages at the ends of the chapters. The book is as long as the reader’s eyes need it to be.',
  'Then it matters that the place is kept. Not the number of the page, which means nothing any more, but the word one had got to. A good servant moves the furniture without waking the guest.',
  '<h2 id="end">The last page</h2>',
  'Every book has a page after which there is no other. The hand knows it beforehand, by the thickness on the right, and slows down. On a screen it has to be told; and it would be kind to let the last leaf feel a little different from the rest.',
  'After that the book can be closed, or turned back to <a href="leaf.xhtml">the beginning</a>, which costs nothing and has never yet worn out a sheet of this paper.',
];

export function sample() {
  const font = f => readFileSync(new URL(`../../node_modules/@fontsource/literata/files/literata-latin-400-${f}.woff2`, import.meta.url));
  return epub({
    title: 'The Leaf and the Hand',
    metadata: '<dc:creator>le-pli</dc:creator><dc:rights>May be copied freely.</dc:rights>',
    files: { 'style.css': CSS, 'leaf.svg': PICTURE, 'literata.woff2': font('normal'), 'literata-italic.woff2': font('italic'), 'OFL.txt': readFileSync(new URL('../../node_modules/@fontsource/literata/LICENSE', import.meta.url)) },
    chapters: [
      { id: 'title', title: 'Title page', body: '<div class="title"><h1>The Leaf and the Hand</h1><p>a small book about turning pages</p></div>' },
      { id: 'leaf', title: 'The leaf', body: `<h1>The leaf</h1>${paragraphs(LEAF)}`, sub: [['grain', 'The grain']] },
      { id: 'hand', title: 'The hand', body: `<h1>The hand</h1>${paragraphs(HAND)}`, sub: [['slow', 'Slowly'], ['fast', 'Quickly']] },
      { id: 'screen', title: 'The screen', body: `<h1>The screen</h1>${paragraphs(SCREEN)}`, sub: [['words', 'The words on it'], ['end', 'The last page']] },
    ],
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('./sample.epub', import.meta.url), bytes = sample();
  writeFileSync(file, bytes); console.log(`${fileURLToPath(file)}: ${bytes.length} bytes`);
}
