// Writes src/element/boot-text.ts: the text of the function in boot-fn.ts, types left out. Run by `npm run boot -w le-pli`
// (node --experimental-strip-types); tests/element/boot-text.spec.ts fails when the two have parted.
import { writeFileSync } from 'node:fs';
import { boot } from '../src/element/boot-fn.ts';

export const text = `// Made by scripts/make-boot.mjs from boot-fn.ts: do not edit.\nexport const BOOT_FN = ${JSON.stringify(boot.toString().replace(/[ \t]+$/gm, ''))};\n`;
if (process.argv[1] === import.meta.filename) writeFileSync(new URL('../src/element/boot-text.ts', import.meta.url), text);
