import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const which = process.env.POC_ENTRY || 'three';
export default defineConfig({
  base: './',
  plugins: [react()],
  publicDir: 'public',
  build: {
    target: 'es2022',
    outDir: `dist-${which}`,
    emptyOutDir: true,
    rollupOptions: { input: `index-${which}.html` },
  },
});
