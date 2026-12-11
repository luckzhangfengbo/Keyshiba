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

/** 把审核通过的社区投稿预览图一起发布到站点，供广场卡片显示。 */
function copyCommunityPreviews(): Plugin {
  return {
    name: 'copy-community-previews',
    closeBundle() {
      const srcDir = path.resolve(__dirname, 'community');
      if (!fs.existsSync(srcDir)) return;
      const destDir = path.resolve(__dirname, 'dist-web/workshop/community');
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const preview = path.join(srcDir, entry.name, 'preview.png');
        if (!fs.existsSync(preview)) continue;
        const outDir = path.join(destDir, entry.name);
        fs.mkdirSync(outDir, { recursive: true });
        fs.copyFileSync(preview, path.join(outDir, 'preview.png'));
      }
    },
  };
}

export default defineConfig({
  base: '/Keyshiba/workshop/',
  clearScreen: false,
  plugins: [directoryIndex(), copyCommunityPreviews()],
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
