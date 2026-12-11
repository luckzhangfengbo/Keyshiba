import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** 桌面端同样展示社区投稿，构建时把预览图带进 dist/community/。 */
function copyCommunityPreviews(): Plugin {
  return {
    name: 'copy-community-previews',
    closeBundle() {
      const srcDir = path.resolve(__dirname, 'community');
      if (!fs.existsSync(srcDir)) return;
      const destDir = path.resolve(__dirname, 'dist/community');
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
  clearScreen: false,
  assetsInclude: ['**/*.glb'],
  plugins: [copyCommunityPreviews()],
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
        workshop: path.resolve(__dirname, 'workshop.html'),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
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
