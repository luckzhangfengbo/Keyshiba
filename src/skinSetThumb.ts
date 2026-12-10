/**
 * 套装缩略图绘制（dev-only「季节收藏」图鉴复用）。
 *
 * 从 menuMain.ts 的 drawSkinSetThumb / this_roundRect 原样抽取，逻辑保持一致：
 * 桌垫底色 + 三排键帽 + 鼠标剪影 + 宠物装扮色点。只依赖 deskSkins 与 SkinSetDef。
 */

import { deskSkins, type DeskSkinId } from './deskSkins';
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
