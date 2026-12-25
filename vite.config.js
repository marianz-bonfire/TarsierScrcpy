import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';
import vuetify from 'vite-plugin-vuetify';
import { defineConfig } from 'vitest/config';

/** Stylesheets in the head hold back the first paint, which would hide the loading screen. */
const stylesAfterSplash = {
  name: 'styles-after-splash',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const links = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
      const rest = links.reduce((page, link) => page.replace(link, ''), html);
      return rest.replace('</body>', `${links.join('\n')}\n</body>`);
    },
  },
};

export default defineConfig({
  // Must match the GitHub repository name (GitHub Pages project site path).
  base: process.env.BASE_PATH ?? '/TarsierScrcpy/',
  plugins: [vue(), vuetify({ autoImport: true }), stylesAfterSplash],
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
