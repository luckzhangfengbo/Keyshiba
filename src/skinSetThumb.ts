/**
 * 套装缩略图绘制（dev-only「季节收藏」图鉴复用）。
 *
 * 从 menuMain.ts 的 drawSkinSetThumb / this_roundRect 原样抽取，逻辑保持一致：
 * 桌垫底色 + 三排键帽 + 鼠标剪影 + 宠物装扮色点。只依赖 deskSkins 与 SkinSetDef。
 */

import { deskSkins, type DeskSkinId } from './deskSkins';
import { lookFromDeskSkin, shade, type DeskLook } from './customDeskSkins';
import type { SkinSetDef } from './petOutfits';

export function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** 套装卡合成缩略图：桌垫底色 + 键帽排布 + 鼠标剪影 + 宠物装扮色点。 */
export function drawSkinSetThumb(canvas: HTMLCanvasElement, def: SkinSetDef): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const w = canvas.width;
  const h = canvas.height;
  const resolveSkin = (id: DeskSkinId) => deskSkins[id];
  const skin = resolveSkin(def.keyboardSkin);
  const kb = skin.keyboard;
  const mouse = resolveSkin(def.mouseSkin).mouse;
  // classic 无桌垫：用键盘中性色画底板占位
  const matBase = skin.mat?.base ?? kb.plate;
  const matEdge = skin.mat?.edge ?? kb.shell;
  g.clearRect(0, 0, w, h);
  // 桌垫底
  g.fillStyle = matBase;
  roundRect(g, 6, 10, w - 12, h - 20, 10);
  g.fill();
  g.strokeStyle = matEdge;
  g.lineWidth = 1.4;
  roundRect(g, 6, 10, w - 12, h - 20, 10);
  g.stroke();
  // 键盘：三排键帽 + 修饰键
  const capY = 20;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9; i++) {
      const isMod = row === 2 && i < 3;
      g.fillStyle = isMod ? kb.modTop : kb.capTop;
      roundRect(g, 16 + i * 11 + row * 3, capY + row * 9, 9, 7, 2);
      g.fill();
    }
  }
  // 鼠标剪影
  g.fillStyle = mouse.base;
  g.beginPath();
  g.ellipse(w - 44, h / 2 + 2, 13, 19, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = mouse.seamStrong;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(w - 44, h / 2 - 16);
  g.lineTo(w - 44, h / 2 - 2);
  g.stroke();
  // 宠物装扮色点：帽/外套/包/尾灯
  const outfit = def.outfit;
  if (outfit) {
    const dots = [
      outfit.hat?.accent ?? outfit.hat?.main,
      outfit.jacket?.main,
      outfit.bag?.strap,
      outfit.tailLight?.glow,
    ].filter(Boolean) as string[];
    dots.forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(18 + i * 11, h - 19, 3.6, 0, Math.PI * 2);
      g.fill();
    });
  }
}

interface DeskKeyDef {
  label: string;
  w: number;
  accent?: boolean;
}

/** 参考站同款 15u / 5 排 65% 键帽布局。 */
const DESK_KEY_ROWS: DeskKeyDef[][] = [
  [
    { label: 'ESC', w: 1, accent: true }, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='].map((label) => ({ label, w: 1 })),
    { label: 'Back', w: 2 },
  ],
  [
    { label: 'Tab', w: 1.5 }, ...['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']'].map((label) => ({ label, w: 1 })),
    { label: '\\', w: 1.5 },
  ],
  [
    { label: 'Caps', w: 1.75 }, ...['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'"].map((label) => ({ label, w: 1 })),
    { label: 'Enter', w: 2.25, accent: true },
  ],
  [
    { label: 'Shift', w: 2.25 }, ...['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/'].map((label) => ({ label, w: 1 })),
    { label: 'Shift', w: 1.75 }, { label: '↑', w: 1 },
  ],
  [
    { label: 'Ctrl', w: 1.25 }, { label: 'Win', w: 1.25 }, { label: 'Alt', w: 1.25 },
    { label: '', w: 6.25 }, { label: 'Alt', w: 1 }, { label: 'Fn', w: 1 }, { label: 'Ctrl', w: 1 },
    { label: '←', w: 1 }, { label: '↓', w: 1 }, { label: '→', w: 1 },
  ],
];

/** 参考站键鼠大图：8 色模型 → 65% 键盘 + 独立滚轮鼠标。 */
export function drawDeskLookThumb(canvas: HTMLCanvasElement, look: DeskLook): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const w = canvas.width;
  const h = canvas.height;
  g.save();
  g.setTransform(w / 480, 0, 0, h / 220, 0, 0);
  g.clearRect(0, 0, 480, 220);
  g.fillStyle = '#f5f2ec';
  g.fillRect(0, 0, 480, 220);

  // 桌垫只用一层浅底，别抢键盘鼠标的视觉重心。
  g.fillStyle = '#eee9de';
  roundRect(g, 14, 22, 452, 178, 12);
  g.fill();
  g.strokeStyle = '#ddd6c8';
  g.lineWidth = 1.2;
  g.stroke();

  // 鼠标：参考站是左侧竖椭圆 + 中缝 + 彩色滚轮。
  g.save();
  g.translate(58, 112);
  g.rotate(0.22);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath();
  g.ellipse(1.5, 5, 27, 45, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = look.mouseBody;
  g.beginPath();
  g.ellipse(0, 0, 26, 44, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(36,36,41,0.24)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 42);
  g.lineTo(0, 2);
  g.stroke();
  g.fillStyle = look.wheel;
  roundRect(g, -3.2, 3, 6.4, 15, 3.2);
  g.fill();
  g.strokeStyle = look.mouseBorder;
  g.lineWidth = 1.7;
  g.beginPath();
  g.ellipse(0, 0, 26, 44, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  // 键盘：底壳 + 定位板 + 五排独立键帽。
  const kx = 112;
  const ky = 50;
  const kw = 340;
  const kh = 128;
  g.fillStyle = 'rgba(0,0,0,0.18)';
  roundRect(g, kx + 2, ky + 6, kw, kh, 9);
  g.fill();
  g.fillStyle = look.base;
  roundRect(g, kx, ky, kw, kh, 9);
  g.fill();
  g.strokeStyle = shade(look.base, 0.16);
  g.lineWidth = 1.4;
  g.stroke();
  g.fillStyle = look.deck;
  roundRect(g, kx + 5, ky + 5, kw - 10, kh - 12, 6);
  g.fill();

  const gap = 2.4;
  const innerW = kw - 18;
  const unitW = (innerW - gap * 14) / 15;
  const keyH = (kh - 18 - gap * 4) / 5;
  const keyBorder = shade(look.key, -0.22);
  for (let row = 0; row < DESK_KEY_ROWS.length; row += 1) {
    let x = kx + 9;
    const y = ky + 9 + row * (keyH + gap);
    for (const key of DESK_KEY_ROWS[row]) {
      const keyW = key.w * unitW + (key.w - 1) * gap;
      const top = key.accent ? look.accent : look.key;
      g.fillStyle = shade(top, -0.16);
      roundRect(g, x, y, keyW, keyH, 2.4);
      g.fill();
      g.fillStyle = top;
      roundRect(g, x, y, keyW, keyH - 2.2, 2.4);
      g.fill();
      g.strokeStyle = keyBorder;
      g.lineWidth = 0.65;
      g.stroke();
      if (key.label) {
        g.fillStyle = look.darkText || key.accent ? 'rgba(36,36,41,0.78)' : 'rgba(224,230,235,0.82)';
        g.font = `600 ${key.label.length <= 2 ? 5.8 : 4.2}px -apple-system, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(key.label, x + keyW / 2, y + keyH / 2 - 0.8);
      }
      x += keyW + gap;
    }
  }
  g.restore();
}

/** 键盘广场卡片大图：任意内置/自捏皮肤都走同一套参考绘制。 */
export function drawDeskSkinThumb(canvas: HTMLCanvasElement, id: DeskSkinId): void {
  drawDeskLookThumb(canvas, lookFromDeskSkin(id));
}
