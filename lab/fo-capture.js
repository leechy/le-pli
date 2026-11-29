// Minimal SVG <foreignObject> capture: stylesheets are embedded once (with resources inlined), the element is cloned as-is.
const toDataURL = async (url) => { const b = await (await fetch(url)).blob(); return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); };
const cache = new Map(); const inline = (u) => { if (!cache.has(u)) cache.set(u, toDataURL(u)); return cache.get(u); };
async function inlineCssUrls(css, base) {
  const re = /url\((['"]?)([^'")]+)\1\)/g; const jobs = [];
  css.replace(re, (m, q, u) => { if (!u.startsWith('data:')) jobs.push(inline(new URL(u, base).href).then(d => [m, `url("${d}")`])); return m; });
  for (const [m, d] of await Promise.all(jobs)) css = css.split(m).join(d);
  return css;
}
export async function prepareCss(doc = document) {
  let out = '';
  for (const s of doc.styleSheets) { let rules; try { rules = s.cssRules; } catch { continue; }
    out += await inlineCssUrls([...rules].map(r => r.cssText).join('\n'), s.href || doc.baseURI); }
  return out;
}
// Feature test, run once: does viewBox scaling reach foreignObject content? (a 1x1 box must fill a 2x2 image)
// The box is positioned on purpose: WebKit scales plain blocks but not elements that get their own layer.
let vbProbe;
const viewBoxScales = () => vbProbe ??= (async () => {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2" viewBox="0 0 1 1"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;overflow:hidden;width:1px;height:1px;background:#000"></div></foreignObject></svg>');
  try { await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(1, 1, 1, 1).data[3] > 200; } catch { return false; }
})();
export async function captureFO(el, { scale = 1, css }) {
  const { width, height } = el.getBoundingClientRect();
  const clone = el.cloneNode(true);
  const src = el.querySelectorAll('img'), dst = clone.querySelectorAll('img');
  await Promise.all([...src].map(async (im, i) => { dst[i].setAttribute('src', await inline(im.currentSrc || im.src)); }));
  // Inside an SVG image <a href> is not a link (Chromium, WebKit), so the UA rule `:any-link{underline; link colour}` is lost: carry it over.
  const links = e => [...(e.matches('a[href]') ? [e] : []), ...e.querySelectorAll('a[href]')], dl = links(clone);
  links(el).forEach((a, i) => { const cs = getComputedStyle(a); dl[i].style.color = cs.color; dl[i].style.textDecoration = cs.textDecoration; });
  clone.style.margin = '0';
  const xhtml = new XMLSerializer().serializeToString(clone);
  // viewBox scaling is the most faithful (Chromium: 0.02% diff at 2x) but WebKit ignores it for layered foreignObject content;
  // there CSS zoom is the closest substitute (0.3% at 2x; transform:scale gives 0.8%, zoom in Chromium 0.25%).
  const style = `<style xmlns="http://www.w3.org/1999/xhtml">${css.replace(/</g, '\\3c ')}</style>`;
  const svg = scale === 1 || await viewBoxScales()
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%">${style}${xhtml}</foreignObject></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}"><foreignObject width="100%" height="100%">${style}<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;zoom:${scale}">${xhtml}</div></foreignObject></svg>`;
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  return img; // drawable into 2D canvas or usable as WebGL texture source
}
// Fonts inside an SVG image finish loading after decode(); render once and wait until the picture stops changing.
export async function warmUp(el, css) {
  const img = await captureFO(el, { scale: 1, css });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true });
  const sum = () => { x.clearRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 16) s = (s + d[i] * (i % 251 + 1)) | 0; return s; };
  let prev = sum(), same = 0;
  for (let i = 0; i < 40 && same < 3; i++) { await new Promise(r => setTimeout(r, 40)); const s = sum(); same = s === prev ? same + 1 : 0; prev = s; }
}
