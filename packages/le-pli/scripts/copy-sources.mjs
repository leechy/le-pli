// Svelte's and Solid's components go into the package as they were written: whoever uses them compiles them, for the
// browser or for a server, as their own. Run at the end of the build.
import { cpSync, mkdirSync } from 'node:fs';

const from = new URL('../src/', import.meta.url), to = new URL('../dist/', import.meta.url);
mkdirSync(new URL('svelte/', to), { recursive: true });
for (const file of ['svelte/LePli.svelte', 'svelte/LePliPage.svelte', 'svelte/index.js', 'svelte/index.d.ts', 'solid.jsx', 'solid.d.ts']) cpSync(new URL(file, from), new URL(file, to));
