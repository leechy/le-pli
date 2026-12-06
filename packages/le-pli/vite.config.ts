import { defineConfig } from 'vite';

// The core as one ES module; type declarations come from tsc (see the build script).
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
