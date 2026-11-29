// Compares what people expected with what a model does, over every saved gesture that has an answer.
// Usage: npm run stand:report [-- [--model name] [--set key=value ...] [id ...]]
//   prints  <id> expected=<yes|no> got=<flipped|returned> <ok|MISMATCH>   per recording, then  <matches>/<total>
// This is a report, not a test: the exit code is 0 whatever the numbers are.
import { allRecordingIds, loadRecording, openReplayPage } from './lib.mjs';

const args = process.argv.slice(2), ids = [], values = {};
let model = 'curl';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--model') model = args[++i];
  else if (args[i] === '--set') { const [k, v] = (args[++i] ?? '').split('='); values[k] = Number(v); }
  else ids.push(args[i]);
}
const recordings = (ids.length ? ids : allRecordingIds()).map(loadRecording).filter(r => r && r.expectedFlip !== null);

const { page, close } = await openReplayPage();
let matches = 0;
try {
  for (const rec of recordings) {
    const r = await page.evaluate(([x, m, v]) => window.replay.run(x, m, v, false), [rec, model, values]);
    const ok = (r.settled === 'flipped') === rec.expectedFlip;
    if (ok) matches++;
    console.log(`${rec.id} expected=${rec.expectedFlip ? 'yes' : 'no'} got=${r.settled ?? 'unsettled'} ${ok ? 'ok' : 'MISMATCH'}`);
  }
  console.log(`${matches}/${recordings.length}`);
} catch (e) { console.error(e.message.split('\n')[0]); }
await close();
process.exit(0);
