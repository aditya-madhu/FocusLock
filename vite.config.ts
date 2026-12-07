import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const entry = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'chrome120',
    rollupOptions: {
      input: {
        popup: entry('./popup.html'),
        dashboard: entry('./dashboard.html'),
        blocked: entry('./blocked.html'),
        worker: entry('./src/background/worker.ts'),
      },
      output: { entryFileNames: chunk => chunk.name === 'worker' ? 'worker.js' : 'assets/[name]-[hash].js' },
    },
  },
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'] },
});
