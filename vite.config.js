import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import vuetify from 'vite-plugin-vuetify';
import { defineConfig } from 'vitest/config';

/**
 * Stylesheets in the head hold back the first paint, which would hide the loading screen.
 * Load them as print styles, which do not block, and switch them on when ready. They keep
 * their place in the head because Vuetify's theme styles must come after them.
 */
const nonBlockingStyles = {
  name: 'non-blocking-styles',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) =>
      html.replaceAll(
        '<link rel="stylesheet"',
        `<link rel="stylesheet" media="print" onload="this.media='all'"`
      ),
  },
};
export default defineConfig({
  // Must match the GitHub repository name (GitHub Pages project site path).
  base: process.env.BASE_PATH ?? '/TarsierScrcpy/',
  plugins: [vue(), vuetify({ autoImport: true }), nonBlockingStyles],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  optimizeDeps: {
    // Loads its audio worklet through `import.meta.url`, which pre-bundling breaks.
    exclude: ['@yume-chan/pcm-player'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/**/*.test.js'],
    environment: 'node',
  },
});
