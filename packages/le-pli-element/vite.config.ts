import { defineConfig } from 'vite';

// Two entries: the classes (no side effects) and `define`. The core stays a dependency, never bundled in.
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts', define: 'src/define.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    rollupOptions: { external: ['le-pli'] },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
