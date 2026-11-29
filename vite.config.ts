import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/capture/index.ts', formats: ['es'], fileName: 'capture' },
  },
});
