import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// VITE_BASE_PATH is set to /epiwatch-pkd/ for the GitHub Pages demo build.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_DEV_API || 'http://localhost:8000', changeOrigin: true } }
  },
  build: { chunkSizeWarningLimit: 1600, sourcemap: false }
});
