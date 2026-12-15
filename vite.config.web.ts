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

/** 把审核通过的社区投稿资源（宠物预览、配饰 PNG、键鼠预览）一起发布到站点。 */
function copyCommunityAssets(): Plugin {
  return {
    name: 'copy-community-assets',
    closeBundle() {
      const groups = [
        { from: 'community', to: 'dist-web/workshop/community', file: 'preview.png' },
        { from: 'community-accessories', to: 'dist-web/workshop/community-accessories', file: 'accessory.png' },
        { from: 'community-desks', to: 'dist-web/workshop/community-desks', file: 'preview.png' },
      ];
      for (const group of groups) {
        const srcDir = path.resolve(__dirname, group.from);
        if (!fs.existsSync(srcDir)) continue;
        const destDir = path.resolve(__dirname, group.to);
        for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const asset = path.join(srcDir, entry.name, group.file);
          if (!fs.existsSync(asset)) continue;
          const outDir = path.join(destDir, entry.name);
          fs.mkdirSync(outDir, { recursive: true });
          fs.copyFileSync(asset, path.join(outDir, group.file));
        }
      }
    },
  };
}

export default defineConfig({
  base: '/Keyshiba/workshop/',
  clearScreen: false,
  plugins: [directoryIndex(), copyCommunityAssets()],
  // 猫照识别 Worker 内动态 import transformers.js，会拆出多 chunk；iife 不支持拆包，
  // 内联动态导入保持单文件 classic Worker（兼容 Safari 13 与旧浏览器）。
  worker: {
    format: 'iife',
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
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
