// Runs the capture module in the installed Firefox (macOS) without Playwright: Firefox takes its own headless screenshot.
// The test bench (tests/pages/harness.html?hold) keeps its load event pending (image /hold) until it has captured
// its page through createCapturer and POSTed the result to /done.
// Usage: node lab/run-fo-firefox.mjs [app name, default Firefox]     Exit code 1 when the capture is off.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFile } from 'child_process';
import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch'; import { createServer } from 'vite';
const app = process.argv[2] || 'Firefox', LIMIT = 0.0005; // foreignObject in Firefox at 1x: <= 0.05%
let held = [], report, gotReport, ref1, failed = false;
const hold = { name: 'le-pli-hold', configureServer(s) { s.middlewares.use((q, r, next) => {
  if (q.url.startsWith('/hold')) { held.push(r); return; }
  if (q.url === '/done') { let b = ''; q.on('data', d => b += d); q.on('end', () => { report = JSON.parse(b); r.writeHead(204); r.end(); for (const h of held) { h.writeHead(204); h.end(); } held = []; gotReport(); }); return; }
  next(); }); } };
const server = await createServer({ server: { host: '127.0.0.1', port: 5188, strictPort: false }, plugins: [hold], logLevel: 'silent' });
await server.listen(); const port = server.httpServer.address().port;
fs.mkdirSync('lab/out', { recursive: true });
const W = 600, H = 800;
const crop = (src, x) => { const d = new PNG({ width: W, height: H }); PNG.bitblt(src, d, x, 0, W, H, 0, 0); return d; };
const diff = (a, b, name) => { const d = new PNG({ width: W, height: H }), n = pixelmatch(a.data, b.data, d.data, W, H, { threshold: 0.1 });
  fs.writeFileSync(`lab/out/firefox-diff-${name}.png`, PNG.sync.write(d)); return n / (W * H); };
for (const dpr of [1, 2]) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'le-pli-ff-')), shot = path.resolve(`lab/out/firefox-page@${dpr}.png`);
  fs.writeFileSync(path.join(prof, 'user.js'), `user_pref("layout.css.devPixelsPerPx", "${dpr}");\n`);
  fs.rmSync(shot, { force: true }); report = null; const reported = new Promise(r => gotReport = r);
  // `open` is required: Firefox started directly from a sandboxed shell cannot create its profile.
  const exited = new Promise(r => execFile('open', ['-W', '-n', '-a', app, '--args', '--headless', '--profile', prof, '--window-size', `${1300 * dpr},${900 * dpr}`, '--screenshot', shot, `http://127.0.0.1:${port}/tests/pages/harness.html?hold`], { timeout: 90000 }, r));
  await Promise.race([reported, exited]); await exited; fs.rmSync(prof, { recursive: true, force: true });
  if (!report || !fs.existsSync(shot)) { console.log(`=== ${app} DPR ${dpr}: no ${report ? 'screenshot' : 'report'}`); failed = true; continue; }
  console.log(`=== ${report.ua.replace(/^.*(Firefox\/[\d.]+).*$/, '$1')} DPR ${report.dpr}: backend ${report.backend}, texture ${report.size.width}x${report.size.height}`);
  if (report.backend !== 'foreign-object' || report.size.width !== W * dpr || report.size.height !== H * dpr || !report.png) { console.log('FAIL: unexpected backend or texture size'); failed = true; continue; }
  if (dpr === 1) { // the headless screenshot is exact at 1x: reference at x=0, texture at x=610
    const page = PNG.sync.read(fs.readFileSync(shot)); ref1 = crop(page, 0);
    const d = diff(ref1, crop(page, 610), '1x'); console.log(`visible diff ${(100 * d).toFixed(3)}% (limit ${100 * LIMIT}%)`); if (d > LIMIT) failed = true;
  } else if (ref1) {
    // Headless Firefox always screenshots at 1x, so there is no 2x reference. Sanity check instead:
    // the 2x texture, box-downscaled, against the 1x reference (catches wrong scale/crop, not subpixel detail).
    const big = PNG.sync.read(Buffer.from(report.png.split(',')[1], 'base64')), small = new PNG({ width: W, height: H });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { let s = 0;
      for (let j = 0; j < dpr; j++) for (let i = 0; i < dpr; i++) s += big.data[((y * dpr + j) * big.width + x * dpr + i) * 4 + c];
      small.data[(y * W + x) * 4 + c] = Math.round(s / (dpr * dpr)); }
    const d = diff(ref1, small, '2x-downscaled'); console.log(`downscaled vs 1x reference: ${(100 * d).toFixed(3)}% (approximate, limit 3%)`); if (d > 0.03) failed = true;
  }
}
await server.close();
process.exit(failed ? 1 : 0);
