import { defineConfig } from 'vite';

// React and le-pli stay what they are: dependencies. The file begins with 'use client': it has effects and refs, and a
// framework with server components (Next.js) is to know.
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    rollupOptions: { external: ['react', /^le-pli(\/.*)?$/], output: { banner: `'use client';` } },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
