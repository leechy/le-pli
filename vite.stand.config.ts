import { defineConfig } from 'vite';
import { devStore } from './stand/dev-store-plugin';

// The stand: a multi-page site of its own, built into dist-stand/ for Firebase Hosting.
export default defineConfig({
  root: 'stand',
  publicDir: false,
  plugins: [devStore()],
  server: { fs: { allow: ['..'] } },
  build: {
    outDir: '../dist-stand',
    emptyOutDir: true,
    target: 'esnext',
    rollupOptions: { input: ['stand/index.html', 'stand/check.html', 'stand/replay.html'] },
  },
});
