import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// The one list of languages; src/i18n reads the same file.
const localeTable = JSON.parse(readFileSync(new URL('./src/i18n/locales.json', import.meta.url), 'utf8'));

const lib = (path) => fileURLToPath(new URL(`../packages/${path}`, import.meta.url));

// The site builds against the library's sources, so it is always in step with the commit it sits in.
// Longest alias first: Vite takes the first match.
export default defineConfig({
  // The toolbar reads localStorage on its own; off, so that the page under test runs only the site's code.
  devToolbar: { enabled: false },
  i18n: {
    locales: localeTable.map((l) => l.code),
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: false },
  },
  vite: {
    resolve: {
      alias: [
        { find: 'le-pli-element/define', replacement: lib('le-pli-element/src/define.ts') },
        { find: 'le-pli-element', replacement: lib('le-pli-element/src/index.ts') },
        { find: /^le-pli\/autoplay$/, replacement: lib('le-pli/src/autoplay.ts') },
        { find: /^le-pli$/, replacement: lib('le-pli/src/index.ts') },
      ],
    },
  },
});
