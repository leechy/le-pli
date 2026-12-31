import path from 'node:path';
import { defineConfig } from 'vite';
import { devStore } from './stand/dev-store-plugin';

// The stand: a multi-page site of its own, built into dist-stand/ for Firebase Hosting.
export default defineConfig({
  root: 'stand',
  publicDir: false,
  plugins: [devStore()],
  // The workspace packages from their sources (the published builds are not needed to run the stand).
  // A cache of its own: the tests run this server beside the one of vite.config.ts, and two servers with different
  // settings in one cache each throw away what the other has prepared (React, for tests/react).
  cacheDir: 'node_modules/.vite-stand',
  resolve: {
    alias: [
      ...['define', 'autoplay', 'boot', 'core', 'react'].map(name => ({ find: new RegExp(`^le-pli/${name}$`), replacement: path.resolve(import.meta.dirname, `packages/le-pli/src/${name}.ts`) })),
      { find: /^le-pli-foliate$/, replacement: path.resolve(import.meta.dirname, 'packages/le-pli-foliate/src/index.ts') },
      { find: /^le-pli$/, replacement: path.resolve(import.meta.dirname, 'packages/le-pli/src/index.ts') },
    ],
  },
  // Saved recordings land in stand/data/: do not reload the page under the person's finger when one is written.
  server: { fs: { allow: ['..'] }, watch: { ignored: ['**/stand/data/**', '**/stand/out/**'] } },
  // Pre-bundle at start-up: discovered lazily, these make the dev server reload the page on its first visit.
  optimizeDeps: { include: ['firebase/app', 'firebase/firestore/lite'], exclude: ['foliate-js'] }, // (foliate's modules load each other as a book needs them)
  build: {
    outDir: '../dist-stand',
    emptyOutDir: true,
    target: 'esnext',
    // Absolute paths: relative ones are resolved against `root` by the dev server's dependency scan and are not found.
    rollupOptions: { input: ['index', 'check', 'replay', 'side', 'book', 'view-test', 'element-test', 'boot-test', 'react-test', 'epub', 'epub-test'].map(n => path.resolve(import.meta.dirname, `stand/${n}.html`)) },
  },
});
