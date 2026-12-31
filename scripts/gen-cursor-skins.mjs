/**
 * 生成内置角色鼠标指针套装（CUR/ANI + 界面预览 PNG）。
 * 运行：node scripts/gen-cursor-skins.mjs
 * 依赖 yt-cursor-skin Skill 自带的 sharp 运行时（仅开发期生成素材用）。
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

// Rust 端运行时只取最大尺寸档再重采样到用户选择的 32–128 px，因此静态 CUR 只保留 128 一档
const SIZES = [128];
const ANIM_FRAMES = 8;
// 界面指针详情只展示这 12 个状态，其余 3 个状态仍会生成进系统指针套装，但不额外做预览图
const PREVIEW_ICONS = new Set([
  'Arrow', 'Help', 'AppStarting', 'Wait', 'Crosshair', 'IBeam',
  'NWPen', 'Hand', 'No', 'SizeNS', 'SizeWE', 'SizeAll',
]);
const C = 256; // 设计画布坐标
const RENDER_SCALE = 2; // 2 倍超采样光栅化，保证 128 px 档边缘锐利

/* ─── CUR / ANI 二进制封装 ─── */
const u32 = (...a) => {
  const b = Buffer.alloc(a.length * 4);
  a.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4));
  return b;
};
const u16 = (...a) => {
  const b = Buffer.alloc(a.length * 2);
  a.forEach((v, i) => b.writeUInt16LE(v & 0xffff, i * 2));
  return b;
};
const chunk = (id, ...bs) => {
  const b = Buffer.concat(bs);
  return Buffer.concat([Buffer.from(id), u32(b.length), b, Buffer.alloc(b.length % 2)]);
};

function ani(frames, rate) {
  const n = frames.length;
  return chunk(
    'RIFF',
    Buffer.from('ACON'),
    chunk('anih', u32(36, n, n, 0, 0, 0, 0, rate, 1)),
    chunk('LIST', Buffer.from('fram'), ...frames.map((b) => chunk('icon', b))),
  );
}

async function iconDib(srcPng, n) {
  const { data, info } = await sharp(srcPng)
    .resize(n, n, { fit: 'contain', background: '#00000000', kernel: 'lanczos3' })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const maskStride = Math.ceil(w / 32) * 4;
  const pixels = Buffer.alloc(w * 4 * h);
  const mask = Buffer.alloc(maskStride * h);
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 4;
    const dstRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const s = srcRow + x * 4;
      const d = dstRow + x * 4;
      const a = data[s + 3];
      pixels[d] = data[s + 2];
      pixels[d + 1] = data[s + 1];
      pixels[d + 2] = data[s];
      pixels[d + 3] = a;
      if (a < 8) mask[y * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  const header = Buffer.concat([u32(40, w, h * 2, 0x200001, 0, pixels.length + mask.length, 0, 0, 0, 0)]);
  return Buffer.concat([header, pixels, mask]);
}

async function curFile(srcPng, hotspot, sizes = SIZES) {
  const [hx, hy] = hotspot;
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head[2] = 2; // CUR
  u16(sizes.length).copy(head, 4);
  const parts = [head];
  let offset = head.length;
  for (let i = 0; i < sizes.length; i++) {
    const n = sizes[i];
    const dib = await iconDib(srcPng, n);
    const j = 6 + i * 16;
    head[j] = n === C ? 0 : n;
    head[j + 1] = n === C ? 0 : n;
    head[j + 4] = Math.min(n - 1, Math.max(0, Math.round((hx / C) * n)));
    head[j + 6] = Math.min(n - 1, Math.max(0, Math.round((hy / C) * n)));
    head.writeUInt32LE(dib.length, j + 8);
    head.writeUInt32LE(offset, j + 12);
    offset += dib.length;
    parts.push(dib);
  }
  return Buffer.concat(parts);
}

/* ─── 图形生成 ─── */
const HALO = '#FFF8E8';

function shape(d, fill, ink, w = 7) {
  return (
    `<path d="${d}" fill="${fill}" stroke="${HALO}" stroke-width="${w + 5}" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="${d}" fill="${fill}" stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
  );
}
function stroke(d, ink, w = 7, color) {
  const c = color || ink;
  return (
    `<path d="${d}" fill="none" stroke="${HALO}" stroke-width="${w + 5}" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`
  );
}
function sparkle(x, y, s, fill, ink) {
  const d = `M0 ${-s} Q${s * 0.18} ${-s * 0.18} ${s} 0 Q${s * 0.18} ${s * 0.18} 0 ${s} Q${-s * 0.18} ${s * 0.18} ${-s} 0 Q${-s * 0.18} ${-s * 0.18} 0 ${-s} Z`;
  return `<g transform="translate(${x} ${y})">${shape(d, fill, ink, 4)}</g>`;
}
function rawImgTag(src, x, y, w, h) {
  return `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${src}"/>`;
}
function svgWrap(inner) {
  const px = C * RENDER_SCALE;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${px}" height="${px}" viewBox="0 0 ${C} ${C}">${inner}</svg>`,
  );
}

const ARROW_D = 'M24 12 L24 184 L68 146 L104 220 L140 204 L104 132 L162 132 Z';

function arrowSymbol(p) {
  const defs = p.arrowGrad
    ? `<defs><linearGradient id="arrowGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${p.arrowGrad[0]}"/><stop offset="100%" stop-color="${p.arrowGrad[1]}"/></linearGradient></defs>`
    : '';
  const fill = p.arrowGrad ? 'url(#arrowGrad)' : p.fill;
  return (
    defs +
    shape(ARROW_D, fill, p.ink, 8) +
    stroke('M40 42 L40 148', p.accent, 5, p.accent) +
    sparkle(214, 50, 14, p.spark, p.ink)
  );
}

function badge(cx, cy, r, fill, ink, inner) {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${HALO}" stroke-width="10"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${ink}" stroke-width="7"/>` +
    inner
  );
}

function spinnerDots(cx, cy, r, t, fill, ink) {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * 2 * (i + t)) / 6 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const rr = 5.5 + i * 1.1;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(1)}" fill="${fill}" stroke="${ink}" stroke-width="3.5"/>`;
  }
  return out;
}

function orbitSparkles(cx, cy, r, t, fill, ink) {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * 2 * (i + t)) / 6 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    out += sparkle(x.toFixed(1), y.toFixed(1), 6 + (i % 2) * 3, fill, ink);
  }
  return out;
}

function doubleArrowD(x1, y1, x2, y2, head = 26, half = 18) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const hw = 12;
  const p = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const startBaseX = x1 + ux * head;
  const startBaseY = y1 + uy * head;
  const endBaseX = x2 - ux * head;
  const endBaseY = y2 - uy * head;
  return [
    `M ${p(x1, y1)}`,
    `L ${p(startBaseX + px * half, startBaseY + py * half)}`,
    `L ${p(startBaseX + px * hw, startBaseY + py * hw)}`,
    `L ${p(endBaseX + px * hw, endBaseY + py * hw)}`,
    `L ${p(endBaseX + px * half, endBaseY + py * half)}`,
    `L ${p(x2, y2)}`,
    `L ${p(endBaseX - px * half, endBaseY - py * half)}`,
    `L ${p(endBaseX - px * hw, endBaseY - py * hw)}`,
    `L ${p(startBaseX - px * hw, startBaseY - py * hw)}`,
    `L ${p(startBaseX - px * half, startBaseY - py * half)}`,
    'Z',
  ].join(' ');
}

const ICONS = {
  Arrow: { hot: [24, 12] },
  Help: { hot: [24, 12] },
  AppStarting: { hot: [24, 12] },
  Wait: { hot: [128, 128] },
  Crosshair: { hot: [128, 128] },
  IBeam: { hot: [128, 128] },
  NWPen: { hot: [54, 204] },
  No: { hot: [128, 128] },
  SizeNS: { hot: [128, 128] },
  SizeWE: { hot: [128, 128] },
  SizeNWSE: { hot: [128, 128] },
  SizeNESW: { hot: [128, 128] },
  SizeAll: { hot: [128, 128] },
  UpArrow: { hot: [128, 20] },
  Hand: { hot: [88, 24] },
};

function arrowWithPortrait(char, extra = '', motion = null) {
  const p = char.palette;
  const m = motion ?? { x: 0, y: 0, pulse: 1 };
  const [x, y, w, h] = char.portraitRect;
  const nw = w * m.pulse;
  const nh = h * m.pulse;
  return (
    rawImgTag(char.portrait, x + m.x - (nw - w) / 2, y + m.y - (nh - h) / 2, nw, nh) +
    arrowSymbol(p) +
    extra
  );
}

function buildSVG(char, icon, frame) {
  const p = char.palette;
  const cs = char.charScale ?? 1;
  const anim = frame !== null && frame !== undefined;
  const t = anim ? frame : 0;
  const wave = anim ? Math.sin(t * Math.PI * 2) : 0;
  const sway = anim ? Math.round(Math.cos(t * Math.PI * 2) * 4) : 0;
  const pulse = anim ? 1 + wave * 0.06 : 1;
  const bob = anim ? Math.round(wave * 8) : 0;
  const motion = { x: sway, y: bob, pulse };
  const imgTag = (src, x, y, w, h) => {
    const nw = w * cs * pulse;
    const nh = h * cs * pulse;
    const cx = x + w / 2 + sway;
    const cy = y + h / 2;
    return rawImgTag(src, cx - nw / 2, cy - nh / 2, nw, nh);
  };
  switch (icon) {
    case 'Arrow':
      return arrowWithPortrait(char, sparkle(198, 188, 10, p.spark, p.ink), motion);
    case 'Help': {
      const jump = anim ? Math.round(-Math.abs(Math.sin(t * Math.PI * 2)) * 14) : 0;
      const r = 34 + (anim ? wave * 3 : 0);
      const q = badge(204, 62 + bob + jump, r, p.accent, p.ink,
        `<text x="204" y="${80 + bob + jump}" text-anchor="middle" font-family="Arial, sans-serif" font-size="48" font-weight="900" fill="${HALO}" stroke="${p.ink}" stroke-width="3">?</text>`);
      return arrowWithPortrait(char, q, motion);
    }
    case 'AppStarting': {
      const ring = `<circle cx="204" cy="72" r="34" fill="${p.soft}" stroke="${HALO}" stroke-width="10"/><circle cx="204" cy="72" r="34" fill="${p.soft}" stroke="${p.ink}" stroke-width="6"/>` +
        spinnerDots(204, 72, 22, t, p.spark, p.ink) +
        sparkle(214 + sway, 116 + bob, 8 + (wave + 1) * 3, p.spark, p.ink) +
        sparkle(172 - sway, 44 + bob, 6 + (1 - wave) * 2, p.spark, p.ink);
      return arrowWithPortrait(char, ring, motion);
    }
    case 'Wait': {
      const ring = `<circle cx="128" cy="128" r="104" fill="${p.soft}" stroke="${HALO}" stroke-width="12" opacity=".55"/><circle cx="128" cy="128" r="104" fill="none" stroke="${HALO}" stroke-width="12"/><circle cx="128" cy="128" r="104" fill="none" stroke="${p.ink}" stroke-width="7"/>` +
        spinnerDots(128, 128, 100, t, p.spark, p.ink) +
        (anim ? orbitSparkles(128, 128, 82, t + 0.5, p.accent2 || p.spark, p.ink) : '');
      const small = char.waitImage ? imgTag(char.waitImage, 62, 56 + bob, 132, 132) : imgTag(char.portrait, 64, 52 + bob, 128, 128);
      const zzz = `<text x="190" y="${74 + bob}" font-family="Arial, sans-serif" font-size="32" font-weight="900" fill="${p.spark}" stroke="${p.ink}" stroke-width="2.5">z</text><text x="212" y="${50 + bob}" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="${p.spark}" stroke="${p.ink}" stroke-width="2">z</text>`;
      return ring + small + zzz;
    }
    case 'Crosshair': {
      const c = [128, 128];
      const arrows =
        shape(`M128 24 L150 54 L136 54 L136 106 L120 106 L120 54 L106 54 Z`, p.fill, p.ink, 7) +
        shape(`M128 232 L150 202 L136 202 L136 150 L120 150 L120 202 L106 202 Z`, p.fill, p.ink, 7) +
        shape(`M24 128 L54 106 L54 120 L106 120 L106 136 L54 136 L54 150 Z`, p.fill, p.ink, 7) +
        shape(`M232 128 L202 106 L202 120 L150 120 L150 136 L202 136 L202 150 Z`, p.fill, p.ink, 7) +
        shape(`M128 100 L156 128 L128 156 L100 128 Z`, p.fill, p.ink, 7) +
        sparkle(128, 128, 11 + (wave + 1) * 5, p.spark, p.ink) +
        (anim ? orbitSparkles(128, 128, 80, t, p.accent2 || p.spark, p.ink) : '');
      const face = char.faceImage ? imgTag(char.faceImage, 164, 164, 88, 88) : imgTag(char.portrait, 164, 164, 88, 88);
      return arrows + face;
    }
    case 'IBeam': {
      const ib =
        shape('M86 34 H170 V58 H150 V198 H170 V222 H86 V198 H106 V58 H86 Z', p.fill, p.ink, 8) +
        stroke('M128 62 V194', p.accent, 4, p.accent) +
        imgTag(char.bustImage, 136, 54 + bob, 116, 148);
      return ib;
    }
    case 'NWPen': {
      const pen =
        shape('M188 34 L224 70 L112 186 L66 204 L80 158 Z', p.fill, p.ink, 8) +
        shape('M196 46 L212 62 L128 146 L110 130 Z', p.accent, p.ink, 5) +
        shape('M66 204 L82 158 L112 186 Z', p.spark, p.ink, 6) +
        imgTag(char.bustImage, 140, 22, 108, 112);
      return pen;
    }
    case 'No': {
      const ring =
        `<circle cx="128" cy="128" r="100" fill="${p.soft}" stroke="${HALO}" stroke-width="12"/>` +
        `<circle cx="128" cy="132" r="100" fill="${p.soft}" opacity=".55"/>` +
        imgTag(char.portrait, 34, 30 + bob, 154, 154) +
        shape('M58 58 L198 198', 'none', p.ink, 0) +
        `<path d="M58 58 L198 198" stroke="${HALO}" stroke-width="24" stroke-linecap="round"/>` +
        `<path d="M58 58 L198 198" stroke="#E4485A" stroke-width="16" stroke-linecap="round"/>` +
        `<circle cx="128" cy="128" r="100" fill="none" stroke="${HALO}" stroke-width="12"/><circle cx="128" cy="128" r="100" fill="none" stroke="#E4485A" stroke-width="10"/>`;
      return ring;
    }
    case 'SizeNS': {
      return (
        shape(doubleArrowD(128, 26, 128, 230, 42, 34), p.fill, p.ink, 8) +
        sparkle(128, 128, 14, p.spark, p.ink) +
        imgTag(char.bustImage, 150, 150 + bob, 92, 92)
      );
    }
    case 'SizeWE': {
      return (
        shape(doubleArrowD(26, 128, 230, 128, 42, 34), p.fill, p.ink, 8) +
        sparkle(128, 128, 14, p.spark, p.ink) +
        imgTag(char.bustImage, 152, 148 + bob, 92, 92)
      );
    }
    case 'SizeNWSE': {
      return (
        shape(doubleArrowD(36, 36, 220, 220, 42, 34), p.fill, p.ink, 8) +
        sparkle(128, 128, 14, p.spark, p.ink) +
        imgTag(char.bustImage, 148, 24 + bob, 92, 92)
      );
    }
    case 'SizeNESW': {
      return (
        shape(doubleArrowD(220, 36, 36, 220, 42, 34), p.fill, p.ink, 8) +
        sparkle(128, 128, 14, p.spark, p.ink) +
        imgTag(char.bustImage, 20, 24 + bob, 92, 92)
      );
    }
    case 'SizeAll': {
      const plus =
        shape('M128 14 L154 46 L140 46 L140 116 L210 116 L210 102 L242 128 L210 154 L210 140 L140 140 L140 210 L154 210 L128 242 L102 210 L116 210 L116 140 L46 140 L46 154 L14 128 L46 102 L46 116 L116 116 L116 46 L102 46 Z', p.fill, p.ink, 8);
      return plus + sparkle(128, 128, 13, p.spark, p.ink) + imgTag(char.bustImage, 152, 152 + bob, 90, 90);
    }
    case 'UpArrow': {
      const up =
        shape('M128 18 L188 88 L152 88 L152 228 L104 228 L104 88 L68 88 Z', p.fill, p.ink, 8) +
        stroke('M128 108 V206', p.accent, 4, p.accent);
      return up + imgTag(char.bustImage, 144, 118 + bob, 108, 124);
    }
    case 'Hand': {
      const hand =
        shape('M76 28 Q92 24 96 42 L96 106 L110 92 Q122 84 132 96 L164 136 Q182 162 170 192 L148 228 L74 228 Q56 204 58 174 L64 110 L62 54 Q64 38 76 38 Z', p.fill, p.ink, 8) +
        stroke('M64 168 Q102 182 148 168', p.accent, 4, p.accent) +
        imgTag(char.bustImage, 132, 128 + bob, 108, 108);
      return hand;
    }
    default:
      return arrowWithPortrait(char);
  }
}

/* ─── 素材预处理 ─── */
/** 清理近零透明噪点，并从四边连通的纯白背景做洪泛抠图，保留角色自身的奶白描边。 */
async function cutWhiteBg(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    if (out[i * 4 + 3] < 16) out[i * 4 + 3] = 0;
  }
  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const isBg = (idx) => {
    const p = idx * 4;
    return out[p + 3] === 0 || (out[p] >= 244 && out[p + 1] >= 244 && out[p + 2] >= 244);
  };
  const push = (idx) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isBg(idx)) stack[top++] = idx;
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (top > 0) {
    const idx = stack[--top];
    out[idx * 4 + 3] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x < w - 1) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y < h - 1) push(idx + w);
  }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function prepImages(char) {
  const src = path.resolve(root, char.source);
  let base = sharp(src);
  if (char.crop) base = base.extract(char.crop);
  let trimmed = await base.png().toBuffer();
  const meta = await sharp(trimmed).metadata();
  if (char.cutWhite || !meta.hasAlpha) {
    trimmed = await cutWhiteBg(trimmed);
  }
  trimmed = await sharp(trimmed).trim().png().toBuffer();
  const portrait = await sharp(trimmed).resize({ height: 230, width: 230, fit: 'inside' }).png().toBuffer();
  let waitImage = null;
  if (char.waitSource) {
    let waitTrimmed = await cutWhiteBg(await sharp(path.resolve(root, char.waitSource)).png().toBuffer());
    waitTrimmed = await sharp(waitTrimmed).trim().png().toBuffer();
    waitImage = (await sharp(waitTrimmed).resize({ height: 230, width: 230, fit: 'inside' }).png().toBuffer()).toString('base64');
  }
  return {
    ...char,
    portrait: portrait.toString('base64'),
    bustImage: portrait.toString('base64'),
    faceImage: portrait.toString('base64'),
    waitImage,
  };
}

const CHARS = [
  {
    id: 'gongsun-li',
    name: '公孙离',
    source: 'public/cursor-pets/gongsun-li/idle.png',
    portraitRect: [76, 12, 180, 210],
    charScale: 1.18,
    palette: {
      ink: '#3C3348',
      fill: '#FFF6E6',
      accent: '#D77B8E',
      accent2: '#3F8E84',
      spark: '#F6C667',
      soft: '#FFF0F4',
    },
  },
  {
    id: 'nailong',
    name: '奶龙',
    source: 'public/cursor-pets/nailong-3d/frames/idle-00.png',
    portraitRect: [132, 62, 108, 190],
    palette: {
      ink: '#5B3A17',
      fill: '#FFF8E2',
      accent: '#E9A02F',
      accent2: '#7FB36A',
      spark: '#FFD35C',
      soft: '#FFF7DC',
    },
  },
  {
    id: 'nailong-2d',
    name: '奶龙像素',
    source: 'public/cursor-pets/nailong-2d/spritesheet.webp',
    crop: { left: 0, top: 0, width: 192, height: 208 },
    portraitRect: [122, 46, 126, 196],
    palette: {
      ink: '#533413',
      fill: '#FFF6D8',
      accent: '#F4A623',
      accent2: '#63A44F',
      spark: '#FFE066',
      soft: '#FFF5CE',
    },
  },
  {
    id: 'dongfang-yao',
    name: '东方曜',
    source: 'generated-images/dongfang-yao-main.png',
    waitSource: 'generated-images/dongfang-yao-sleep.png',
    cutWhite: true,
    portraitRect: [106, 42, 150, 174],
    palette: {
      ink: '#35204F',
      fill: '#FFF8EA',
      accent: '#8E6AC0',
      accent2: '#F2C766',
      spark: '#F7D77A',
      soft: '#F5EAFF',
    },
  },
  {
    id: 'sang-qi',
    name: '桑启',
    source: 'generated-images/sangqi-main.png',
    waitSource: 'generated-images/sangqi-sleep.png',
    cutWhite: true,
    portraitRect: [108, 34, 148, 188],
    palette: {
      ink: '#3B2418',
      fill: '#DFF5FF',
      arrowGrad: ['#FFF3C8', '#5CC4F0'],
      accent: '#36AEE3',
      accent2: '#F2A93B',
      spark: '#FFD24A',
      soft: '#E8F8FF',
    },
  },
  {
    id: 'wang-zhaojun',
    name: '王昭君',
    source: 'generated-images/wangzhaojun-main.png',
    waitSource: 'generated-images/wangzhaojun-sleep.png',
    cutWhite: true,
    portraitRect: [86, 22, 168, 206],
    charScale: 1.16,
    palette: {
      ink: '#4A2B5C',
      fill: '#FDE9FF',
      arrowGrad: ['#FFF0FA', '#D9A8F0'],
      accent: '#B46AD6',
      accent2: '#E79BE8',
      spark: '#C87AE6',
      soft: '#FCEBFF',
    },
  },
  {
    id: 'da-qiao',
    name: '大乔',
    source: 'generated-images/daqiao-main.png',
    waitSource: 'generated-images/daqiao-sleep.png',
    cutWhite: true,
    portraitRect: [92, 30, 162, 196],
    charScale: 1.14,
    palette: {
      ink: '#6D6AA8',
      fill: '#FFF9F2',
      arrowGrad: ['#FFF9F0', '#EDE7FF'],
      accent: '#8E9CE4',
      accent2: '#FFD86B',
      spark: '#FFD86B',
      soft: '#F3F0FF',
    },
  },
  {
    id: 'doria',
    name: '朵莉亚',
    source: 'generated-images/doria-main.png',
    waitSource: 'generated-images/doria-sleep.png',
    cutWhite: true,
    portraitRect: [88, 24, 166, 204],
    charScale: 1.16,
    palette: {
      ink: '#1E4F52',
      fill: '#FFF8E4',
      arrowGrad: ['#FFF9E6', '#E8F6E4'],
      accent: '#2E9C8A',
      accent2: '#F2C95A',
      spark: '#F2C95A',
      soft: '#E4F7F0',
    },
  },
  {
    id: 'feng-baobao-pixel',
    name: '冯宝宝像素',
    source: 'generated-images/baobao-pixel-main.png',
    waitSource: 'generated-images/baobao-pixel-sleep.png',
    portraitRect: [116, 22, 136, 226],
    charScale: 1.08,
    palette: {
      ink: '#26334D',
      fill: '#EAF2FF',
      arrowGrad: ['#FFF9EC', '#BCD8F5'],
      accent: '#4C7BB8',
      accent2: '#F2C95A',
      spark: '#FFD66B',
      soft: '#EAF2FF',
    },
  },
  {
    id: 'feng-baobao',
    name: '冯宝宝',
    source: 'generated-images/baobao-q.png',
    waitSource: 'generated-images/baobao-sleep.png',
    cutWhite: true,
    portraitRect: [96, 30, 160, 192],
    charScale: 1.14,
    palette: {
      ink: '#23324B',
      fill: '#FFF9EE',
      arrowGrad: ['#FFF9EC', '#C9DDF5'],
      accent: '#4B7CB8',
      accent2: '#F2C95A',
      spark: '#FFD56B',
      soft: '#EAF3FF',
    },
  },
  {
    id: 'zhang-chulan',
    name: '张楚岚',
    source: 'generated-images/chulan-main.png',
    waitSource: 'generated-images/chulan-sleep.png',
    cutWhite: true,
    portraitRect: [98, 30, 158, 192],
    charScale: 1.14,
    palette: {
      ink: '#1E2A45',
      fill: '#FFF8E8',
      arrowGrad: ['#FFF7E2', '#9CC9FF'],
      accent: '#3E7FD1',
      accent2: '#FFD45A',
      spark: '#FFD45A',
      soft: '#E8F3FF',
    },
  },
  {
    id: 'wang-ye',
    name: '王也',
    source: 'generated-images/wangye-main.png',
    waitSource: 'generated-images/wangye-sleep.png',
    cutWhite: true,
    portraitRect: [96, 28, 160, 196],
    charScale: 1.14,
    palette: {
      ink: '#26344C',
      fill: '#F4F8FF',
      arrowGrad: ['#FFFFFF', '#BFD3E8'],
      accent: '#6C8AAE',
      accent2: '#F2C95A',
      spark: '#F7D77A',
      soft: '#EEF4FA',
    },
  },
  {
    id: 'zhuge-qing',
    name: '诸葛青',
    source: 'generated-images/zhuge-main.png',
    waitSource: 'generated-images/zhuge-sleep.png',
    cutWhite: true,
    portraitRect: [96, 30, 160, 192],
    charScale: 1.14,
    palette: {
      ink: '#1C2752',
      fill: '#FFF9EC',
      arrowGrad: ['#FFF6E0', '#8FB6F2'],
      accent: '#3C6FD1',
      accent2: '#F2C95A',
      spark: '#FFD45A',
      soft: '#E9F1FF',
    },
  },
  {
    id: 'xia-he',
    name: '夏禾',
    source: 'generated-images/xiahe-main.png',
    waitSource: 'generated-images/xiahe-sleep.png',
    cutWhite: true,
    portraitRect: [96, 30, 160, 192],
    charScale: 1.14,
    palette: {
      ink: '#5A2A48',
      fill: '#FFF2F7',
      arrowGrad: ['#FFF4F7', '#F6A8C8'],
      accent: '#E05892',
      accent2: '#4BB8A8',
      spark: '#FFD06B',
      soft: '#FFF0F6',
    },
  },
  {
    id: 'xue-fan',
    name: '哭坟人',
    source: 'generated-images/kufen-main.png',
    waitSource: 'generated-images/kufen-sleep.png',
    cutWhite: true,
    portraitRect: [96, 26, 160, 198],
    charScale: 1.14,
    palette: {
      ink: '#26343E',
      fill: '#E8F2F2',
      arrowGrad: ['#F4F7F2', '#9CB8B4'],
      accent: '#5D7E7A',
      accent2: '#8FD6CB',
      spark: '#9BE0D4',
      soft: '#EAF3F1',
    },
  },
  {
    id: 'zhang-zhiwei',
    name: '老天师',
    source: 'generated-images/laotianshi-main.png',
    waitSource: 'generated-images/laotianshi-sleep.png',
    cutWhite: true,
    portraitRect: [96, 28, 160, 194],
    charScale: 1.14,
    palette: {
      ink: '#3A2E1E',
      fill: '#FFF9E8',
      arrowGrad: ['#FFF8E2', '#F2C96B'],
      accent: '#C9973A',
      accent2: '#FFD76B',
      spark: '#FFD76B',
      soft: '#FFF6E0',
    },
  },
];

function charFromPrepared(prep) {
  const basePortrait = prep.portrait;
  const baseBust = prep.bustImage;
  const baseFace = prep.faceImage;
  const baseWait = prep.waitImage;
  return {
    ...prep,
    get portrait() { return basePortrait; },
    get bustImage() { return baseBust; },
    get faceImage() { return baseFace; },
    waitImage: baseWait,
  };
}

function packSkin(rustDir, packDir) {
  fs.mkdirSync(packDir, { recursive: true });
  for (const name of fs.readdirSync(rustDir)) {
    const src = path.join(rustDir, name);
    if (!fs.statSync(src).isFile()) continue;
    const packed = zlib.deflateSync(fs.readFileSync(src), { level: 9, memLevel: 9 });
    fs.writeFileSync(path.join(packDir, `${name}.z`), packed);
  }
}

async function main() {
  const outPublic = path.join(root, 'public', 'cursor-skins');
  const outRust = path.join(root, 'src-tauri', 'cursor-skins');
  const outPacked = path.join(root, 'src-tauri', 'cursor-skins-z');
  // 只清理本脚本负责的皮肤目录；*-2 是 import-cursor-skin.mjs 接入的手绘版，同角色的第二套，不要碰
  for (const { id } of CHARS) {
    for (const base of [outPublic, outRust, outPacked]) fs.rmSync(path.join(base, id), { recursive: true, force: true });
  }
  fs.mkdirSync(outPublic, { recursive: true });
  fs.mkdirSync(outRust, { recursive: true });
  fs.mkdirSync(outPacked, { recursive: true });

  for (const raw of CHARS) {
    const prep = await prepImages(raw);
    const char = charFromPrepared(prep);
    const pubDir = path.join(outPublic, char.id);
    const rustDir = path.join(outRust, char.id);
    fs.mkdirSync(pubDir, { recursive: true });
    fs.mkdirSync(rustDir, { recursive: true });
    console.log('生成', char.name);

    const animated = new Set(['Help', 'AppStarting', 'Wait', 'Crosshair']);
    for (const icon of Object.keys(ICONS)) {
      const staticSvg = svgWrap(buildSVG(char, icon, null));
      if (PREVIEW_ICONS.has(icon)) {
        const preview = await sharp(Buffer.from(staticSvg))
          .resize(128, 128, { fit: 'contain', background: '#00000000' })
          .webp({ quality: 86, effort: 6 })
          .toBuffer();
        fs.writeFileSync(path.join(pubDir, `${icon}.webp`), preview);
      }

      if (animated.has(icon)) {
        const frames = [];
        for (let f = 0; f < ANIM_FRAMES; f++) {
          const fsvg = svgWrap(buildSVG(char, icon, f / ANIM_FRAMES));
          const fpng = await sharp(fsvg).png().toBuffer();
          const cur = await curFile(fpng, ICONS[icon].hot, [128]);
          frames.push(cur);
        }
        fs.writeFileSync(path.join(rustDir, `${icon}.ani`), ani(frames, 8));
      } else {
        const staticPng = await sharp(staticSvg).png().toBuffer();
        const cur = await curFile(staticPng, ICONS[icon].hot);
        fs.writeFileSync(path.join(rustDir, `${icon}.cur`), cur);
      }
    }
    packSkin(rustDir, path.join(outPacked, char.id));
    console.log('  ok', fs.readdirSync(rustDir).length, '个指针文件');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
