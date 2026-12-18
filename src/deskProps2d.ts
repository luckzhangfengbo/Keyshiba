/**
 * 2D 桌面摆件：猫爪杯 / 辉光管时钟 / 小台灯 / 小盆栽 / 小鱼缸 的矢量画法。
 *
 * 只依赖 Canvas 2D，坐标是引擎的逻辑像素，(x, y) 为摆件底边中点（贴在桌面上）。
 * 造型走和 2D 键盘一致的“扁平 + 单侧压暗”手法：亮面、暗侧、一条高光，描边很细。
 */

import { mixHex, type DeskCupStyle, type DeskScenePalette, type PlantStage } from './deskScene';
import type { SteamPuff } from './ambientFx';

export interface Point2 {
  x: number;
  y: number;
}

/** 各摆件底边中点在逻辑坐标里的落点。 */
export interface DeskPropsLayout2d {
  lamp: Point2;
  clock: Point2;
  fishTank: Point2;
  cup: Point2;
  plant: Point2;
}

export const PROP_HIT_2D: Readonly<Record<keyof DeskPropsLayout2d, { w: number; h: number }>> = {
  lamp: { w: 30, h: 62 },
  clock: { w: 54, h: 16 },
  fishTank: { w: 56, h: 32 },
  cup: { w: 24, h: 24 },
  plant: { w: 30, h: 36 },
};

function roundedRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function groundShadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  g.fillStyle = 'rgba(18,20,28,0.22)';
  g.beginPath();
  g.ellipse(x, y - ry * 0.35, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function paw(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y + s * 0.25, s * 0.42, s * 0.32, 0, 0, Math.PI * 2);
  g.fill();
  for (const [dx, dy, r] of [
    [-0.36, -0.18, 0.16],
    [0, -0.3, 0.17],
    [0.36, -0.18, 0.16],
  ]) {
    g.beginPath();
    g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
    g.fill();
  }
}

// ------------------------------------------------------------------ 猫爪杯

export function drawCup2d(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  style: DeskCupStyle,
  pal: DeskScenePalette,
  steam: readonly SteamPuff[],
  time: number,
  ripple: number,
): void {
  const H = 20;
  const R = 7.5;
  groundShadow(g, x, y, 13, 3);
  // 碟子
  g.fillStyle = pal.secondary;
  g.beginPath();
  g.ellipse(x, y - 1.5, 11.5, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.10)';
  g.beginPath();
  g.ellipse(x, y - 0.8, 11.5, 1.8, 0, 0, Math.PI);
  g.fill();

  const top = y - 3 - H;
  const glass = style === 'glass';
  // 杯身：上宽下窄
  const body = (): void => {
    g.beginPath();
    g.moveTo(x - R, top);
    g.bezierCurveTo(x - R * 0.95, top + H * 0.6, x - R * 0.72, y - 6, x - R * 0.62, y - 3);
    g.lineTo(x + R * 0.62, y - 3);
    g.bezierCurveTo(x + R * 0.72, y - 6, x + R * 0.95, top + H * 0.6, x + R, top);
    g.closePath();
  };
  if (glass) {
    // 玻璃杯：先画茶水，再描一层半透明的杯壁
    const drinkTop = top + 6;
    g.fillStyle = mixHex(pal.primary, '#c97a2b', 0.55);
    g.beginPath();
    g.moveTo(x - R * 0.9, drinkTop);
    g.bezierCurveTo(x - R * 0.86, drinkTop + H * 0.4, x - R * 0.7, y - 6, x - R * 0.62, y - 3);
    g.lineTo(x + R * 0.62, y - 3);
    g.bezierCurveTo(x + R * 0.7, y - 6, x + R * 0.86, drinkTop + H * 0.4, x + R * 0.9, drinkTop);
    g.closePath();
    g.globalAlpha = 0.8;
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.ellipse(x, drinkTop, R * 0.9, 1.6, 0, 0, Math.PI * 2);
    g.fill();
    body();
    g.fillStyle = 'rgba(214,238,250,0.34)';
    g.fill();
    g.strokeStyle = 'rgba(120,170,200,0.7)';
    g.lineWidth = 1;
    g.stroke();
  } else {
    body();
    g.fillStyle = style === 'enamel' ? pal.primary : pal.light;
    g.fill();
    // 右侧压暗
    g.save();
    body();
    g.clip();
    g.fillStyle = 'rgba(0,0,0,0.13)';
    g.fillRect(x + R * 0.25, top - 1, R, H + 2);
    // 左侧高光
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(x - R * 0.62, top + 3, 1.6, H - 7);
    g.restore();
    if (style === 'enamel') {
      g.fillStyle = pal.deep;
      g.fillRect(x - R, top - 0.5, R * 2, 2.2);
      g.fillRect(x - R * 0.93, top + H * 0.46, R * 1.86, 1.2);
    }
    paw(g, x, top + H * 0.56, 9, style === 'enamel' ? pal.light : pal.deep);
  }
  // 杯口
  g.fillStyle = glass ? 'rgba(230,246,255,0.6)' : mixHex(pal.light, '#ffffff', 0.4);
  g.beginPath();
  g.ellipse(x, top, R, 2, 0, 0, Math.PI * 2);
  g.fill();
  if (!glass) {
    g.fillStyle = '#5a3a22';
    g.beginPath();
    g.ellipse(x, top + 0.3, R * 0.78, 1.3, 0, 0, Math.PI * 2);
    g.fill();
  }
  // 杯把
  g.strokeStyle = glass ? 'rgba(214,238,250,0.8)' : style === 'enamel' ? pal.deep : pal.secondary;
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(x + R + 1.5, top + H * 0.5, 4.6, -Math.PI * 0.42, Math.PI * 0.42);
  g.stroke();

  // 涟漪：被喝了一口
  if (ripple > 0.01) {
    g.strokeStyle = `rgba(255,255,255,${(0.7 * ripple).toFixed(3)})`;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(x, top + 0.3, R * (0.3 + (1 - ripple) * 0.7), 1.2, 0, 0, Math.PI * 2);
    g.stroke();
  }
  // 热气
  for (const p of steam) {
    const u = p.age / p.life;
    const a = Math.sin(u * Math.PI) * 0.5;
    if (a <= 0.01) continue;
    const px = x + p.x * 6 + p.drift * u * 5 + Math.sin(time * 1.7 + p.seed * 5) * 1.2;
    const py = top - 3 - u * 15;
    g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    g.beginPath();
    g.arc(px, py, 2 + u * 3.6, 0, Math.PI * 2);
    g.fill();
  }
}

// ------------------------------------------------------------------ 辉光管时钟

export function drawClock2d(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  pal: DeskScenePalette,
  digits: readonly number[],
  colon: boolean,
): void {
  const W = 52;
  const H = 14;
  groundShadow(g, x, y, 28, 3.5);
  roundedRect(g, x - W / 2, y - 3, W, 5, 2);
  g.fillStyle = pal.deep;
  g.fill();
  roundedRect(g, x - W / 2 + 2, y - H, W - 4, H - 1, 3);
  g.fillStyle = mixHex(pal.deep, '#3a2a20', 0.5);
  g.fill();
  // 顶面高光
  g.fillStyle = 'rgba(255,255,255,0.16)';
  roundedRect(g, x - W / 2 + 5, y - H + 1, W - 10, 1.6, 0.8);
  g.fill();
  // 玻璃面
  g.fillStyle = '#1a120c';
  roundedRect(g, x - W / 2 + 5, y - H + 3.5, W - 10, H - 6.5, 1.5);
  g.fill();
  const text = `${digits[0]}${digits[1]}${colon ? ':' : ' '}${digits[2]}${digits[3]}`;
  g.save();
  g.font = '700 8px "Consolas", "Courier New", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#ff7a2f';
  g.shadowBlur = 6;
  g.fillStyle = '#ffb066';
  g.fillText(text, x, y - H / 2 + 1.6);
  g.restore();
}

// ------------------------------------------------------------------ 小台灯

export function drawLamp2d(g: CanvasRenderingContext2D, x: number, y: number, pal: DeskScenePalette, on: number): void {
  const stemH = 36;
  groundShadow(g, x, y, 16, 4);
  // 底座
  g.fillStyle = pal.deep;
  g.beginPath();
  g.ellipse(x, y - 2, 13, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = pal.secondary;
  g.beginPath();
  g.ellipse(x, y - 3.2, 10, 2.6, 0, 0, Math.PI * 2);
  g.fill();
  // 灯杆
  g.strokeStyle = pal.secondary;
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y - 4);
  g.lineTo(x, y - 4 - stemH);
  g.stroke();
  // 灯罩（梯形）
  const shadeTop = y - 4 - stemH;
  const shadeH = 15;
  const shade = (): void => {
    g.beginPath();
    g.moveTo(x - 6, shadeTop);
    g.lineTo(x + 6, shadeTop);
    g.lineTo(x + 16, shadeTop + shadeH);
    g.lineTo(x - 16, shadeTop + shadeH);
    g.closePath();
  };
  if (on > 0.01) {
    // 光锥：从灯罩下沿铺到桌面，越往下越淡
    g.save();
    g.globalCompositeOperation = 'lighter';
    const grad = g.createLinearGradient(0, shadeTop + shadeH, 0, y);
    const glow = pal.lampGlow;
    grad.addColorStop(0, hexAlpha(glow, 0.42 * on));
    grad.addColorStop(1, hexAlpha(glow, 0));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - 15, shadeTop + shadeH);
    g.lineTo(x + 15, shadeTop + shadeH);
    g.lineTo(x + 30, y);
    g.lineTo(x - 30, y);
    g.closePath();
    g.fill();
    // 桌面上的一滩光
    const pool = g.createRadialGradient(x, y - 2, 2, x, y - 2, 30);
    pool.addColorStop(0, hexAlpha(glow, 0.5 * on));
    pool.addColorStop(1, hexAlpha(glow, 0));
    g.fillStyle = pool;
    g.beginPath();
    g.ellipse(x, y - 2, 30, 8, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  shade();
  g.fillStyle = pal.secondary;
  g.fill();
  g.save();
  shade();
  g.clip();
  g.fillStyle = 'rgba(0,0,0,0.14)';
  g.fillRect(x + 2, shadeTop, 16, shadeH);
  g.restore();
  g.strokeStyle = pal.deep;
  g.lineWidth = 1;
  shade();
  g.stroke();
  // 灯罩下沿的亮边 + 灯泡
  g.strokeStyle = hexAlpha(pal.lampGlow, 0.4 + 0.6 * on);
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(x - 16, shadeTop + shadeH);
  g.lineTo(x + 16, shadeTop + shadeH);
  g.stroke();
  if (on > 0.01) {
    g.fillStyle = hexAlpha(pal.lampGlow, on);
    g.beginPath();
    g.arc(x, shadeTop + shadeH + 1.5, 3, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'butt';
}

function hexAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha.toFixed(3)})`;
}

// ------------------------------------------------------------------ 小盆栽

export function drawPlant2d(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  pal: DeskScenePalette,
  stage: PlantStage,
  droop: number,
  splash: number,
): void {
  groundShadow(g, x, y, 14, 3.5);
  const potH = 13;
  const potTop = y - 3 - potH;
  // 叶子画在花盆后面
  const count = [2, 4, 6, 8][stage] ?? 2;
  const height = [9, 14, 19, 23][stage] ?? 9;
  const leafColor = mixHex('#63b45f', '#a3a55c', droop);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rank = Math.floor(i / 2);
    const len = height * (1 - rank * 0.17);
    const lean = side * (0.3 + rank * 0.16 + droop * 0.75);
    const bx = x + side * 2.5;
    const by = potTop + 2;
    const ex = bx + Math.sin(lean) * len;
    const ey = by - Math.cos(lean) * len;
    g.strokeStyle = '#4c8f48';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(bx + Math.sin(lean) * len * 0.4, by - len * 0.6, ex, ey);
    g.stroke();
    g.save();
    g.translate(ex, ey);
    g.rotate(lean * 1.25);
    g.fillStyle = i % 3 === 0 ? mixHex(leafColor, '#ffffff', 0.18) : leafColor;
    g.beginPath();
    g.ellipse(0, -3.2, 3.2, 5.2, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.beginPath();
    g.ellipse(1, -3.2, 1.3, 4.4, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  if (stage >= 3) {
    g.fillStyle = pal.secondary;
    for (const [dx, dy] of [
      [-2.2, 0],
      [2.2, 0],
      [0, -2.2],
      [0, 2.2],
    ]) {
      g.beginPath();
      g.arc(x + dx, potTop - height - 1 + dy, 1.9, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#f5d35e';
    g.beginPath();
    g.arc(x, potTop - height - 1, 1.3, 0, Math.PI * 2);
    g.fill();
  }
  // 托盘 + 花盆
  g.fillStyle = pal.secondary;
  roundedRect(g, x - 11, y - 3.5, 22, 3.5, 1.6);
  g.fill();
  const pot = (): void => {
    g.beginPath();
    g.moveTo(x - 9, potTop);
    g.lineTo(x + 9, potTop);
    g.lineTo(x + 6.5, y - 2.5);
    g.lineTo(x - 6.5, y - 2.5);
    g.closePath();
  };
  pot();
  g.fillStyle = pal.primary;
  g.fill();
  g.save();
  pot();
  g.clip();
  g.fillStyle = 'rgba(0,0,0,0.15)';
  g.fillRect(x + 2, potTop, 8, potH);
  g.fillStyle = 'rgba(255,255,255,0.38)';
  g.fillRect(x - 7, potTop + 3, 1.6, potH - 5);
  g.restore();
  g.fillStyle = pal.secondary;
  roundedRect(g, x - 10, potTop - 1.5, 20, 3.4, 1.4);
  g.fill();
  g.fillStyle = '#3b2a1e';
  g.beginPath();
  g.ellipse(x, potTop + 0.4, 7.6, 1.5, 0, 0, Math.PI * 2);
  g.fill();
  // 浇水溅起的水珠
  if (splash > 0.01) {
    const u = 1 - splash;
    g.fillStyle = `rgba(191,230,245,${(0.9 * Math.min(1, splash * 2)).toFixed(3)})`;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.arc(x + i * 3 * u, potTop - Math.sin(u * Math.PI) * 9 + u * 3, 1.2, 0, Math.PI * 2);
      g.fill();
    }
  }
}

// ------------------------------------------------------------------ 小鱼缸

export function drawTank2d(g: CanvasRenderingContext2D, x: number, y: number, pal: DeskScenePalette, time: number, fishPoseAt: (t: number, i: number) => { x: number; y: number; flip: boolean }): void {
  const W = 54;
  const H = 30;
  const left = x - W / 2;
  const top = y - 3 - H;
  groundShadow(g, x, y, 30, 4.5);
  // 底座
  g.fillStyle = pal.deep;
  roundedRect(g, left - 1.5, y - 4, W + 3, 4.5, 1.8);
  g.fill();
  // 水
  const waterTop = top + 5;
  g.fillStyle = 'rgba(95,185,216,0.5)';
  g.fillRect(left + 1.5, waterTop, W - 3, y - 4 - waterTop);
  // 水草
  g.strokeStyle = '#4f9a55';
  g.lineWidth = 2;
  g.lineCap = 'round';
  for (const [bx, h, dir] of [
    [left + 12, 15, 1],
    [left + 19, 11, -1],
  ]) {
    g.beginPath();
    g.moveTo(bx, y - 6);
    g.quadraticCurveTo(bx + dir * 4, y - 6 - h * 0.6, bx + dir * 2, y - 6 - h);
    g.stroke();
  }
  g.lineCap = 'butt';
  // 小鱼
  for (let i = 0; i < 2; i++) {
    const p = fishPoseAt(time, i);
    const fx = left + 8 + p.x * (W - 16);
    const fy = waterTop + 5 + p.y * (H - 16);
    const dir = p.flip ? -1 : 1;
    g.save();
    g.translate(fx, fy);
    g.scale(dir, 1);
    g.fillStyle = i === 0 ? '#ff8a3d' : '#f6f1e7';
    g.beginPath();
    g.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = i === 0 ? '#ffb066' : '#ff8a3d';
    g.beginPath();
    g.moveTo(-4, 0);
    g.lineTo(-8, -2.6);
    g.lineTo(-8, 2.6);
    g.closePath();
    g.fill();
    g.fillStyle = '#2a2320';
    g.beginPath();
    g.arc(2.6, -0.5, 0.7, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // 气泡
  g.fillStyle = 'rgba(255,255,255,0.65)';
  for (let i = 0; i < 3; i++) {
    const u = (time * 0.26 + i * 0.37) % 1;
    if (u < 0.06) continue;
    g.beginPath();
    g.arc(left + W - 11 - i * 2, y - 7 - u * (H - 14), 0.9, 0, Math.PI * 2);
    g.fill();
  }
  // 水面波光
  const s1 = Math.sin(time * 1.6) * 0.5 + 0.5;
  const s2 = Math.sin(time * 2.3 + 1.7) * 0.5 + 0.5;
  g.fillStyle = `rgba(234,250,255,${(0.2 + 0.5 * s1 * s2).toFixed(3)})`;
  g.fillRect(left + 3, waterTop, W - 6, 1.3);
  // 碎石
  g.fillStyle = mixHex(pal.secondary, '#c9b79a', 0.5);
  g.fillRect(left + 1.5, y - 8.5, W - 3, 4.5);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.arc(left + 6 + i * 7, y - 6.5, 1.3, 0, Math.PI * 2);
    g.fill();
  }
  // 玻璃
  g.strokeStyle = 'rgba(150,196,222,0.9)';
  g.lineWidth = 1.4;
  roundedRect(g, left, top, W, H + 1, 3);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.fillRect(left + 3, top + 6, 2.2, H - 12);
  // 顶框
  g.fillStyle = pal.deep;
  roundedRect(g, left - 1, top - 2, W + 2, 3.2, 1.4);
  g.fill();
}
