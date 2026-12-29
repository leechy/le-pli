import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

const lib = (path) => fileURLToPath(new URL(`../packages/${path}`, import.meta.url));

// The site builds against the library's sources, so it is always in step with the commit it sits in.
// Longest alias first: Vite takes the first match.
export default defineConfig({
  // The toolbar reads localStorage on its own; off, so that the page under test runs only the site's code.
  devToolbar: { enabled: false },
  vite: {
    resolve: {
      alias: [
        { find: 'le-pli-element/define', replacement: lib('le-pli-element/src/define.ts') },
        { find: 'le-pli-element', replacement: lib('le-pli-element/src/index.ts') },
        { find: /^le-pli$/, replacement: lib('le-pli/src/index.ts') },
      ],
    },
  },
});
