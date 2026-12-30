import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative assets also work when the production folder is hosted from a
  // subdirectory or packaged for offline use.
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    css: false,
    // Playwright specs use a different runner and must not be collected by
    // Vitest. CI runs them separately with a single browser worker.
    exclude: ['tests/browser/**', '**/node_modules/**', '**/dist/**'],
  },
});
