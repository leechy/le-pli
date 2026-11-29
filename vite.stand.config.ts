import { defineConfig } from 'vite';
import { devStore } from './stand/dev-store-plugin';

// The stand: a multi-page site of its own, built into dist-stand/ for Firebase Hosting.
export default defineConfig({
  root: 'stand',
  publicDir: false,
  plugins: [devStore()],
  server: { fs: { allow: ['..'] } },
  // Pre-bundle at start-up: discovered lazily, these make the dev server reload the page on its first visit.
  optimizeDeps: { include: ['firebase/app', 'firebase/firestore/lite'] },
  build: {
    outDir: '../dist-stand',
    emptyOutDir: true,
    target: 'esnext',
    rollupOptions: { input: ['stand/index.html', 'stand/check.html', 'stand/replay.html'] },
  },
});
