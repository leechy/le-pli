// Replays one saved gesture without a screen: prints the outcome and writes a 12-frame filmstrip.
// Usage: npm run stand:replay -- <id> [--model name] [--set key=value ...]
//   prints  <id> <model> flipped|returned steps=<n> checksum=<hex>
//   writes  stand/out/<id>-<model>.png  (6 × 2 frames, from the first touch to rest)
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { OUT, loadRecording, openReplayPage } from './lib.mjs';

const args = process.argv.slice(2), id = args[0];
let model = 'curl'; const values = {};
for (let i = 1; i < args.length; i++) {
  if (args[i] === '--model') model = args[++i];
  else if (args[i] === '--set') { const [k, v] = (args[++i] ?? '').split('='); if (!k || !Number.isFinite(Number(v))) { console.error(`bad --set "${args[i]}": use key=number`); process.exit(1); } values[k] = Number(v); }
  else { console.error(`unknown argument "${args[i]}"`); process.exit(1); }
}
const recording = id && loadRecording(id);
if (!recording) { console.error(`no recording "${id ?? ''}" in stand/data/recordings`); process.exit(1); }

const { page, close } = await openReplayPage();
let code = 0;
try {
  const known = await page.evaluate(() => window.replay.models);
  if (!known[model]) throw new Error(`unknown model "${model}" (have: ${Object.keys(known).join(', ')})`);
  for (const k of Object.keys(values)) if (!known[model].includes(k)) throw new Error(`model "${model}" has no parameter "${k}" (has: ${known[model].join(', ')})`);
  const r = await page.evaluate(([rec, m, v]) => window.replay.run(rec, m, v, true), [recording, model, values]);
  console.log(`${id} ${model} ${r.settled ?? 'unsettled'} steps=${r.steps} checksum=${r.checksum}`);
  // Filmstrip: 6 columns × 2 rows.
  const frames = r.frames.map(f => PNG.sync.read(Buffer.from(f.split(',')[1], 'base64'))), { width, height } = frames[0];
  const strip = new PNG({ width: width * 6, height: height * 2 });
  frames.forEach((f, i) => PNG.bitblt(f, strip, 0, 0, width, height, (i % 6) * width, Math.floor(i / 6) * height));
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${id}-${model}.png`);
  fs.writeFileSync(file, PNG.sync.write(strip));
  console.log(`filmstrip: ${path.relative(process.cwd(), file)}`);
} catch (e) { console.error(e.message.split('\n')[0]); code = 1; }
await close();
process.exit(code);
