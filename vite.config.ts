import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { minify: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 3000, modulePreload: false } });
