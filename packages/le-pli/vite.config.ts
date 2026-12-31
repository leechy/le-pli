import { defineConfig } from 'vite';

// One ES module for each way in (the book, its registration, turning by itself, the start before the library, the core,
// and the book for React); what they share lands in chunks of its own. Type declarations come from tsc (see the build
// script). React is not carried: whoever takes le-pli/react has it. That file begins with 'use client': it has effects
// and refs, and a framework with server components (Next.js) is to know.
export default defineConfig({
  build: {
    lib: { entry: { index: 'src/index.ts', define: 'src/define.ts', autoplay: 'src/autoplay.ts', boot: 'src/boot.ts', core: 'src/core.ts', react: 'src/react.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js` },
    rollupOptions: { external: ['react'], output: { banner: chunk => (chunk.name === 'react' ? `'use client';` : '') } },
    outDir: 'dist', target: 'es2022', minify: false, sourcemap: true,
  },
});
