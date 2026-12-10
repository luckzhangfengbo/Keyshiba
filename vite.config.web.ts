import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Web build for the standalone pet workshop (GitHub Pages).
 *
 * Desktop app builds ship the workshop at the site root; for the project page we host it under
 * `/Keyshiba/workshop/`. Rollup emits `workshop.html`, so a tiny plugin also writes `index.html`
 * to keep the public URL directory-style.
 */
function directoryIndex(): Plugin {
  return {
    name: 'workshop-directory-index',
    closeBundle() {
      const dir = path.resolve(__dirname, 'dist-web/workshop');
      fs.copyFileSync(path.join(dir, 'workshop.html'), path.join(dir, 'index.html'));
    },
  };
}

export default defineConfig({
  base: '/Keyshiba/workshop/',
  clearScreen: false,
  plugins: [directoryIndex()],
  build: {
    target: ['safari13', 'chrome90'],
    assetsInlineLimit: 0,
    outDir: 'dist-web/workshop',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        workshop: path.resolve(__dirname, 'workshop.html'),
      },
    },
  },
});
