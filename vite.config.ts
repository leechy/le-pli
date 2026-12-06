import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'packages/le-pli/src/capture/index.ts', formats: ['es'], fileName: 'capture' },
  },
});
