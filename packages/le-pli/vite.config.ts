import { defineConfig } from 'vite';

// The core as one ES module, and turning by itself as another (few need it); type declarations come from tsc (see the build script).
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts', autoplay: 'src/autoplay.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
