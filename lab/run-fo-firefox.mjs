// Runs lab/fo.html in the installed Firefox (macOS) without Playwright: Firefox takes its own headless screenshot.
// The page keeps its load event pending (image /hold) until it has finished capturing and POSTed its results to /done.
// Usage: node lab/run-fo-firefox.mjs [app name, default Firefox]
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFile } from 'child_process';
import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch'; import { serve } from './serve.mjs';
const app = process.argv[2] || 'Firefox';
let held = [], report, gotReport, ref1;
const s = await serve(0, (q, r) => {
  if (q.url.startsWith('/hold')) { held.push(r); return true; }
  if (q.url === '/done') { let b = ''; q.on('data', d => b += d); q.on('end', () => { report = JSON.parse(b); r.writeHead(204); r.end(); for (const h of held) { h.writeHead(204); h.end(); } held = []; gotReport(); }); return true; }
});
fs.mkdirSync('lab/out', { recursive: true });
const crop = (src, x, y, w, h) => { const d = new PNG({ width: w, height: h }); PNG.bitblt(src, d, x, y, w, h, 0, 0); return d; };
for (const dpr of [1, 2]) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'le-pli-ff-')), shot = path.resolve(`lab/out/fo-firefox-page@${dpr}.png`);
  fs.writeFileSync(path.join(prof, 'user.js'), `user_pref("layout.css.devPixelsPerPx", "${dpr}");\n`);
  fs.rmSync(shot, { force: true }); report = null; const reported = new Promise(r => gotReport = r);
  // `open` is required: Firefox started directly from a sandboxed shell cannot create its profile.
  const exited = new Promise(r => execFile('open', ['-W', '-n', '-a', app, '--args', '--headless', '--profile', prof, '--window-size', `${1900 * dpr},${900 * dpr}`, '--screenshot', shot, `http://127.0.0.1:${s.port}/lab/fo.html?hold`], { timeout: 90000 }, r));
  await Promise.race([reported, exited]); await exited; fs.rmSync(prof, { recursive: true, force: true });
  if (!report || !fs.existsSync(shot)) { console.log(`\n=== ${app} DPR ${dpr}: no ${report ? 'screenshot' : 'report'}`); continue; }
  const page = PNG.sync.read(fs.readFileSync(shot)), W = 600, H = 800;
  console.log(`\n=== ${report.ua.replace(/^.*(Firefox\/[\d.]+).*$/, '$1')} DPR ${report.dpr} (page ${page.width}x${page.height})`);
  const diff = (a, b, name) => { const d = new PNG({ width: W, height: H }), n = pixelmatch(a.data, b.data, d.data, W, H, { threshold: 0.1 });
    fs.writeFileSync(`lab/out/fo-firefox-diff-${name}@${dpr}.png`, PNG.sync.write(d)); return `${(100 * n / (W * H)).toFixed(3)}%`; };
  if (dpr === 1) { // the headless screenshot is exact at 1x: three 600px columns with a 10px gap
    ref1 = crop(page, 0, 0, W, H); fs.writeFileSync('lab/out/fo-firefox-ref@1.png', PNG.sync.write(ref1));
    ['first', 'warm'].forEach((k, i) => { const img = crop(page, 610 * (i + 1), 0, W, H);
      fs.writeFileSync(`lab/out/fo-firefox-${k}@1.png`, PNG.sync.write(img)); console.log(`${k.padEnd(6)} visible diff ${diff(ref1, img, k)}`); });
  } else if (report.shot && ref1) {
    // Headless Firefox always screenshots at 1x, so there is no 2x reference. Sanity check instead:
    // the 2x capture, box-downscaled, against the 1x reference (catches wrong scale/crop, not subpixel detail).
    const big = PNG.sync.read(Buffer.from(report.shot.split(',')[1], 'base64')); fs.writeFileSync(`lab/out/fo-firefox-warm@${dpr}.png`, PNG.sync.write(big));
    const small = new PNG({ width: W, height: H });
    if (big.width !== W * dpr || big.height !== H * dpr) console.log(`warm   SIZE ${big.width}x${big.height}`);
    else { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { let s = 0;
        for (let j = 0; j < dpr; j++) for (let i = 0; i < dpr; i++) s += big.data[((y * dpr + j) * big.width + x * dpr + i) * 4 + c];
        small.data[(y * W + x) * 4 + c] = Math.round(s / (dpr * dpr)); }
      console.log(`warm   ${big.width}x${big.height}, downscaled vs 1x reference: ${diff(ref1, small, 'warm-downscaled')} (approximate)`); }
  }
  for (const k of ['prepareCss', 'coldCapture', 'warmUp', 'warmCapture', 'getImageData', 'toDataURL', 'webglUpload', 'bench'])
    if (report[k]) console.log(`${k.padEnd(12)} ${report[k].ok ? 'ok ' : 'FAIL'} ${String(report[k].ms).padStart(7)}ms ${report[k].err || ''}`);
  console.log(`img ${report.img}\nwebgl pixel ${report.webglPixel}  capture median ${report.captureMedianMs}ms${report.fatal ? '  FATAL ' + report.fatal : ''}`);
}
s.close();
