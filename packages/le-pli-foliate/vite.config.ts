import { defineConfig } from 'vite';

// foliate-js stays a dependency too: it loads its own parts (zip, epub, mobi…) only when a book needs them.
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    rollupOptions: { external: ['le-pli', 'le-pli-element', /^foliate-js\//] },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
