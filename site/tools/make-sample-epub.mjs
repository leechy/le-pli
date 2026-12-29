// Builds site/public/examples/parser/sample.epub: the small book the "bring your own parser" example opens.
// The text is original and lives here. Run with `npm run make:epub -w le-pli-site`, and commit the result.
import JSZip from 'jszip';
import { writeFileSync } from 'node:fs';

const title = 'A Sheet of Paper';
const chapters = [
  ['Flat', [
    'A sheet of paper lying on a table is the simplest thing in the room. It has two sides, four edges and no opinion about anything.',
    'Leave it alone and it stays flat. Nothing in it wants to bend. Whatever shape it takes, something else gave it that shape.',
    'This is why paper is good to write on. It keeps still, it keeps what you put on it, and it asks for nothing back.',
    'It is also why a page in a book is interesting. A page is a sheet that is not left alone: one edge is held, and the rest is free.',
  ]],
  ['Held', [
    'Bind a sheet along one edge and it can no longer slide. It can only swing around the line that holds it.',
    'Near the binding the paper hardly moves at all. Further out it travels further, and the free edge sweeps the widest arc of any part of the page.',
    'Paper is stiff along its length and soft across its thickness. It will curl into a cylinder or a cone gladly, but it will not stretch, and it will not fold without being forced.',
    'So a page that is lifted takes the gentlest curve it can find between the hand that lifts it and the spine that holds it.',
    'Every book you have opened has shown you this. You did not need to notice. Your hand knew what the paper would do.',
  ]],
  ['Turned', [
    'To turn a page you take it somewhere along its free edge and carry it over. The page follows, bending where it must.',
    'Take it by the corner and the bend runs diagonally, a cone opening from the far end of the spine. Take it by the middle and it rises evenly, like a wave.',
    'Halfway over, the page stands on its edge and weighs nothing. Before that point it would rather fall back; after it, it would rather fall forward.',
    'Let go, and it finishes the journey on its own. It lands, slides a little, and is flat again: the simplest thing in the room, showing its other side.',
    'A screen has no paper in it. But a hand that has turned ten thousand pages knows at once whether the thing under its finger is behaving like one.',
  ]],
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const zip = new JSZip();
// The container format wants this entry first and uncompressed.
zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`);
const ids = chapters.map((_, i) => `chapter-${i + 1}`);
zip.file('OEBPS/book.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="id">urn:le-pli:sample</dc:identifier>
    <dc:title>${esc(title)}</dc:title>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-12-29T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${ids.map((id) => `    <item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join('\n')}
  </manifest>
  <spine>
${ids.map((id) => `    <itemref idref="${id}"/>`).join('\n')}
  </spine>
</package>
`);
zip.file('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(title)}</title></head>
<body><nav epub:type="toc"><ol>
${chapters.map(([name], i) => `  <li><a href="${ids[i]}.xhtml">${esc(name)}</a></li>`).join('\n')}
</ol></nav></body></html>
`);
chapters.forEach(([name, paragraphs], i) => {
  zip.file(`OEBPS/${ids[i]}.xhtml`, `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${esc(name)}</title></head>
<body>
  <h1>${esc(name)}</h1>
${paragraphs.map((p) => `  <p>${esc(p)}</p>`).join('\n')}
</body></html>
`);
});

const out = new URL('../public/examples/parser/sample.epub', import.meta.url);
writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', date: new Date('2026-12-29T00:00:00Z') }));
console.log('wrote', out.pathname);
