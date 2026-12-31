/**
 * 把 yt-cursor-skin Skill 产出的手绘光标套装接入 keyshiba，作为同角色的第二套皮肤。
 * 运行：node scripts/import-cursor-skin.mjs <skill输出目录/01-柔粉彩贴纸风> <skinId>
 * 例：node scripts/import-cursor-skin.mjs "generated-images/cursor-jobs/da-qiao/run-xxx/大乔 · 时之奇旅-光标/01-柔粉彩贴纸风" da-qiao-2
 *
 * Skill 输出 32/48/64/96 四档 CUR + 12 帧 ANI（每帧同样四档）。keyshiba 的指针尺寸上限是 128，
 * 这里保留 Skill 的四档（精确命中直通，不发糊），再用 lanczos3 从 96 档补一档 128。
 * 文件名对齐 Rust 端：手写光标 Skill 叫 Pen.cur，keyshiba 叫 NWPen.cur。
 * 同时产出 public/cursor-skins/<id>/*.webp 预览图（128px）和 src-tauri/cursor-skins-z 的 zlib 包。
 * 接入后还需在 src-tauri/src/cursor_skin.rs 的 define_skin_assets!/assets_for 和 src/cursorSkins.ts 登记 id。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { sharp } = require('../.codebuddy/skills/yt-cursor-skin/scripts/runtime.cjs');

const EXTRA_SIZE = 128; // keyshiba 默认尺寸档，Skill 四档里没有
const PREVIEW_ICONS = new Set([
  'Arrow', 'Help', 'AppStarting', 'Wait', 'Crosshair', 'IBeam',
  'NWPen', 'Hand', 'No', 'SizeNS', 'SizeWE', 'SizeAll',
]);
// Skill 文件名前缀序号 → keyshiba 角色名
const ROLE_BY_PREFIX = {
  '01': 'Arrow', '02': 'Help', '03': 'AppStarting', '04': 'Wait', '05': 'Crosshair',
  '06': 'IBeam', '07': 'NWPen', '08': 'No', '09': 'SizeNS', '10': 'SizeWE',
  '11': 'SizeNWSE', '12': 'SizeNESW', '13': 'SizeAll', '14': 'UpArrow', '15': 'Hand',
};

const u32 = (...a) => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; };
const u16 = (...a) => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16LE(v & 0xffff, i * 2)); return b; };
const chunk = (id, ...bs) => { const b = Buffer.concat(bs); return Buffer.concat([Buffer.from(id), u32(b.length), b, Buffer.alloc(b.length % 2)]); };

/** 把一张 RGBA 的 PNG 编码成单档 CUR 的 DIB 体（32bpp + 1bpp AND mask，自底向上）。 */
async function iconDib(png, n) {
  const { data, info } = await sharp(png).resize(n, n, { fit: 'contain', background: '#00000000', kernel: 'lanczos3' })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const maskStride = Math.ceil(w / 32) * 4;
  const pixels = Buffer.alloc(w * 4 * h);
  const mask = Buffer.alloc(maskStride * h);
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 4, dstRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const s = srcRow + x * 4, d = dstRow + x * 4, a = data[s + 3];
      pixels[d] = data[s + 2]; pixels[d + 1] = data[s + 1]; pixels[d + 2] = data[s]; pixels[d + 3] = a;
      if (a < 8) mask[y * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([u32(40, w, h * 2, 0x200001, 0, pixels.length + mask.length, 0, 0, 0, 0), pixels, mask]);
}

/** 读 CUR 目录，返回各档 {n, hx, hy, dib}。 */
function readCur(buf) {
  const count = buf.readUInt16LE(4);
  const out = [];
  for (let i = 0; i < count; i++) {
    const j = 6 + i * 16;
    const n = buf[j];
    const len = buf.readUInt32LE(j + 8), off = buf.readUInt32LE(j + 12);
    out.push({ n, hx: buf.readUInt16LE(j + 4), hy: buf.readUInt16LE(j + 6), dib: buf.subarray(off, off + len) });
  }
  return out;
}

function writeCur(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head[2] = 2; u16(entries.length).copy(head, 4);
  const parts = [head]; let offset = head.length;
  entries.forEach((e, i) => {
    const j = 6 + i * 16;
    head[j] = e.n === 256 ? 0 : e.n; head[j + 1] = e.n === 256 ? 0 : e.n;
    u16(e.hx, e.hy).copy(head, j + 4);
    head.writeUInt32LE(e.dib.length, j + 8); head.writeUInt32LE(offset, j + 12);
    offset += e.dib.length; parts.push(e.dib);
  });
  return Buffer.concat(parts);
}

/** 把 DIB（32bpp，自底向上）解码回 PNG buffer，便于用 sharp 重采样。 */
function dibToPng(dib) {
  const w = dib.readUInt32LE(4), h = dib.readUInt32LE(8) / 2;
  const pixels = Buffer.alloc(w * h * 4);
  const src = dib.subarray(40);
  for (let y = 0; y < h; y++) src.copy(pixels, y * w * 4, (h - 1 - y) * w * 4, (h - y) * w * 4);
  return sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** 从已有 CUR 补一档 128：取最大档解码后 lanczos3 放大。 */
async function addExtraSize(curBuf, extra = EXTRA_SIZE) {
  const entries = readCur(curBuf);
  if (entries.some((e) => e.n === extra)) return curBuf;
  const big = entries.reduce((a, b) => (b.n > a.n ? b : a));
  const png = await dibToPng(big.dib);
  const dib = await iconDib(png, extra);
  const hx = Math.min(extra - 1, Math.round((big.hx / big.n) * extra));
  const hy = Math.min(extra - 1, Math.round((big.hy / big.n) * extra));
  entries.push({ n: extra, hx, hy, dib });
  return writeCur(entries);
}

function iterAniFrames(ani, fn) {
  const j = ani.indexOf('fram') + 4;
  let pos = j;
  while (pos + 8 <= ani.length) {
    const len = ani.readUInt32LE(pos + 4);
    fn(ani.subarray(pos + 8, pos + 8 + len));
    pos += 8 + len;
  }
}

async function upgradeAni(aniBuf) {
  const frames = [];
  iterAniFrames(aniBuf, (f) => frames.push(f));
  const upgraded = [];
  for (const f of frames) upgraded.push(await addExtraSize(f));
  const anihOff = 8 + 4 + 8;
  const anih = Buffer.from(aniBuf.subarray(anihOff + 8, anihOff + 8 + 36));
  return chunk('RIFF', Buffer.from('ACON'), chunk('anih', anih), chunk('LIST', Buffer.from('fram'), ...upgraded.map((b) => chunk('icon', b))));
}

const [srcDir, skinId] = process.argv.slice(2);
if (!srcDir || !skinId) { console.error('用法：node scripts/import-cursor-skin.mjs <skill套装目录> <skinId>'); process.exit(1); }
const cursorDir = path.join(srcDir, '光标');
const pngDir = path.join(srcDir, '透明图片');
if (!fs.existsSync(cursorDir) || !fs.existsSync(pngDir)) { console.error('目录里找不到 光标/ 或 透明图片/：', srcDir); process.exit(1); }

const outRust = path.join(root, 'src-tauri', 'cursor-skins', skinId);
const outPacked = path.join(root, 'src-tauri', 'cursor-skins-z', skinId);
const outPublic = path.join(root, 'public', 'cursor-skins', skinId);
for (const d of [outRust, outPacked, outPublic]) fs.rmSync(d, { recursive: true, force: true });
for (const d of [outRust, outPacked, outPublic]) fs.mkdirSync(d, { recursive: true });

let nCur = 0, nAni = 0;
for (const file of fs.readdirSync(cursorDir).sort()) {
  const prefix = file.slice(0, 2);
  const role = ROLE_BY_PREFIX[prefix];
  if (!role) continue;
  const isAni = file.endsWith('.ani');
  const raw = fs.readFileSync(path.join(cursorDir, file));
  const out = isAni ? await upgradeAni(raw) : await addExtraSize(raw);
  const destName = `${role}${isAni ? '.ani' : '.cur'}`;
  fs.writeFileSync(path.join(outRust, destName), out);
  if (isAni) nAni++; else nCur++;

  if (PREVIEW_ICONS.has(role)) {
    // 预览图取套装里对应序号的透明原图（384px），缩到 128
    const pngFile = fs.readdirSync(pngDir).find((f) => f.startsWith(prefix));
    await sharp(path.join(pngDir, pngFile)).resize(128, 128, { fit: 'contain', background: '#00000000' })
      .webp({ quality: 86, effort: 6 }).toFile(path.join(outPublic, `${role}.webp`));
  }
}
for (const name of fs.readdirSync(outRust)) {
  fs.writeFileSync(path.join(outPacked, `${name}.z`), zlib.deflateSync(fs.readFileSync(path.join(outRust, name)), { level: 9, memLevel: 9 }));
}
console.log(`接入 ${skinId}: ${nCur} CUR + ${nAni} ANI，已补 ${EXTRA_SIZE}px 档；预览 ${fs.readdirSync(outPublic).length} 张`);
