import { defineConfig } from 'vite';

// One ES module for each way in (the book, its registration, turning by itself, the start before the library, the core);
// what they share lands in chunks of its own. Type declarations come from tsc (see the build script).
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts', define: 'src/define.ts', autoplay: 'src/autoplay.ts', boot: 'src/boot.ts', core: 'src/core.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
