// Side-view filmstrips of scripted finger paths (stand/scenarios.ts), to see what a paper model does to the sheet.
// Usage: npm run stand:side -- [scenario ...] [--paper name] [--set key=value ...] [--model name]
//   prints  <scenario> <paper> <flipped|returned|unsettled> steps=<n> checksum=<hex> contacts=<finger states in order>
//   writes  stand/out/side-<scenario>-<paper>.png  (4 × 3 frames, from the first touch to rest)
// Without scenario names it runs them all, for the paper "book".
import fs from 'node:fs';
import path from 'node:path';
import { OUT, openPage } from './lib.mjs';

const args = process.argv.slice(2), names = [], values = {};
let paper = 'book', model = 'rod';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--paper') paper = args[++i];
  else if (args[i] === '--model') model = args[++i];
  else if (args[i] === '--set') { const [k, v] = (args[++i] ?? '').split('='); if (!k || !Number.isFinite(Number(v))) { console.error(`bad --set "${args[i]}": use key=number`); process.exit(1); } values[k] = Number(v); }
  else names.push(args[i]);
}

const { page, close } = await openPage('side.html');
let code = 0;
try {
  const known = await page.evaluate(() => ({ scenarios: window.side.scenarios, papers: window.side.papers }));
  if (!known.papers.includes(paper)) throw new Error(`unknown paper "${paper}" (have: ${known.papers.join(', ')})`);
  for (const n of names) if (!known.scenarios.includes(n)) throw new Error(`unknown scenario "${n}" (have: ${known.scenarios.join(', ')})`);
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of names.length ? names : known.scenarios) {
    const r = await page.evaluate(([n, p, v, m]) => window.side.run(n, p, v, m), [name, paper, values, model]);
    console.log(`${name} ${paper} ${r.settled} steps=${r.steps} checksum=${r.checksum} contacts=${r.contacts}`);
    fs.writeFileSync(path.join(OUT, `side-${name}-${paper}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
  }
} catch (e) { console.error(e.message.split('\n')[0]); code = 1; }
await close();
process.exit(code);
