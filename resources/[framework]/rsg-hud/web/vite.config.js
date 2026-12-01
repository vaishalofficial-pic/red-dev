import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const classicNuiHtml = () => ({
  name: 'classic-nui-html',
  transformIndexHtml(html) {
    return html
      .replace(/\s+crossorigin(?:="[^"]*")?/gi, '')
      .replace(/<script\s+type="module"\s+src="([^"]+)"\s*><\/script>/gi, '<script defer src="$1"></script>');
  },
});

export default defineConfig({
  plugins: [svelte(), classicNuiHtml()],
  base: './',
  build: {
    outDir: '../html',
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        format: 'iife',
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/app.[ext]',
        inlineDynamicImports: true,
      },
    },
  },
});
