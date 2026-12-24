import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * 桌面宠物会用到社区配饰的图片（accessoryArt 按 slug 解析），构建时带进 dist/。
 * 宠物 / 键鼠预览图只服务于工坊页面；工坊已改为网页版，桌面端不再打包。
 */
function copyCommunityAssets(): Plugin {
  return {
    name: 'copy-community-assets',
    closeBundle() {
      const groups = [
        { from: 'community-accessories', to: 'dist/community-accessories', file: 'accessory.png' },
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
      // public/manual（工坊图文手册约 8 MB）只被 workshop.html 使用，而工坊已改为网页版，
      // 桌面版入口只有 main / menu / obs / cursor-overlay，这里把它从桌面版产物里移除。
      fs.rmSync(path.resolve(__dirname, 'dist/manual'), { recursive: true, force: true });

      // 光标宠物只用 WebP 素材：公孙离的 idle/sleep，奶龙 3D 的 idle/walk/sleep 帧。
      // 原始 PNG 与其未用帧保留在 public/ 里，但不带进安装包。
      const cursorPetKeep = new Map<string, Set<string>>([
        ['dist/cursor-pets/gongsun-li', new Set(['idle.webp', 'sleep.webp'])],
        [
          'dist/cursor-pets/nailong-3d/frames',
          new Set([
            ...Array.from({ length: 6 }, (_, i) => `idle-${String(i).padStart(2, '0')}.webp`),
            ...Array.from({ length: 8 }, (_, i) => `walk-${String(i).padStart(2, '0')}.webp`),
            ...Array.from({ length: 6 }, (_, i) => `sleep-${String(i).padStart(2, '0')}.webp`),
          ]),
        ],
      ]);
      for (const [rel, keep] of cursorPetKeep) {
        const dir = path.resolve(__dirname, rel);
        if (!fs.existsSync(dir)) continue;
        for (const name of fs.readdirSync(dir)) {
          if (!keep.has(name)) fs.rmSync(path.join(dir, name), { force: true });
        }
      }
    },
  };
}

export default defineConfig({
  clearScreen: false,
  assetsInclude: ['**/*.glb'],
  plugins: [copyCommunityAssets()],
  // 猫照识别 Worker 内动态 import transformers.js，会拆出多 chunk；iife 不支持拆包，
  // 内联动态导入保持单文件 classic Worker（兼容 Safari 13 与 Win7 WebView2 109）。
  worker: {
    format: 'iife',
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
  build: {
    // Ensure compatibility with macOS 10.15 Catalina WKWebView (Safari 13-15) and Win7 WebView2 109
    target: ['safari13', 'chrome90'],
    // Keep binary audio/webp/json assets as clean files instead of +33% Base64 data URIs in JS chunks
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        menu: path.resolve(__dirname, 'menu.html'),
        obs: path.resolve(__dirname, 'obs.html'),
        'cursor-overlay': path.resolve(__dirname, 'cursor-overlay.html'),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    // Windows 上 Node 解析 localhost 优先得到 ::1，默认只监听 IPv6；而 WebView2 走 IPv4
    // 127.0.0.1，导致 app 加载 devUrl 时显示“无法访问此页面”。显式绑定 IPv4 回环地址。
    host: '127.0.0.1',
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/.worktrees/**',
        '**/dist/**',
        '**/dist-web/**',
        '**/android/**',
        '**/website/**',
        '**/docs/**',
      ],
    },
  },
});
