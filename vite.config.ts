import { defineConfig } from 'vite';
// Built into site/dig so every address is the same on this project's own domain and on play.divyanshupatel.com/dig.
export default defineConfig({ base: '/dig/', build: { outDir: 'site/dig', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900 } });
