#!/usr/bin/env node
// 截取工坊各功能界面，供 scripts/build-manual.py 生成图文手册。
// 前置：先在 5199 端口启动工坊 dev server（vite --config vite.config.web.ts --port 5199）。
// 用法：node scripts/capture-manual-shots.mjs
// 依赖：本机 Chrome（见下方 CHROME 路径，可按需修改）。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:')), '..');
const SHOTS = path.join(ROOT, 'scripts', 'manual-shots');
const PUBLIC = path.join(ROOT, 'public', 'manual');
const SEED = path.join(PUBLIC, '_seed.html');
const PROFILE = path.join(os.tmpdir(), 'keyshiba-manual-profile');
const BASE = 'http://localhost:5199/Keyshiba/workshop';
const views = ['fur', 'pattern', 'shape', 'eyes', 'tail', 'rig', 'explode', 'paint', 'photo', 'accessories', 'gallery', 'keyboards', 'preset', 'pack'];

fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PUBLIC, { recursive: true });
fs.writeFileSync(SEED, `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
localStorage.setItem('keyshiba.workshop.tour','v3');
localStorage.setItem('keyshiba.workshop.lang','zh');
var tab=new URLSearchParams(location.search).get('tab')||'fur';
location.replace('${BASE}/workshop.html?lang=zh&tab='+encodeURIComponent(tab));
</script></body></html>`, 'utf8');

for (const view of views) {
  const file = path.join(SHOTS, `${view}.png`);
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--window-size=1440,900', '--force-device-scale-factor=1', '--virtual-time-budget=10000',
    `--user-data-dir=${PROFILE}`, `--screenshot=${file}`,
    `${BASE}/manual/_seed.html?tab=${view}`,
  ];
  try {
    execFileSync(CHROME, args, { stdio: 'pipe', timeout: 45000 });
    console.log(`${view}: ${fs.statSync(file).size} bytes`);
  } catch (e) {
    console.log(`${view}: FAILED ${(e.stderr?.toString() || e.message).slice(0, 200)}`);
  }
}

// 清理临时文件（尽力而为）。
try { fs.unlinkSync(SEED); } catch { /* ignore */ }
try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch { /* ignore */ }
console.log('截图完成，接着运行：python scripts/build-manual.py');
