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
export async function captureFO(el, { scale = 1, css }) {
  const { width, height } = el.getBoundingClientRect();
  const clone = el.cloneNode(true);
  const src = el.querySelectorAll('img'), dst = clone.querySelectorAll('img');
  await Promise.all([...src].map(async (im, i) => { dst[i].setAttribute('src', await inline(im.currentSrc || im.src)); }));
  clone.style.margin = '0';
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%"><style xmlns="http://www.w3.org/1999/xhtml">${css.replace(/</g, '\\3c ')}</style>${xhtml}</foreignObject></svg>`;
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
