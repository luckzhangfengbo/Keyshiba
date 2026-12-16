/**
 * 套装缩略图绘制（dev-only「季节收藏」图鉴复用）。
 *
 * 从 menuMain.ts 的 drawSkinSetThumb / this_roundRect 原样抽取，逻辑保持一致：
 * 桌垫底色 + 三排键帽 + 鼠标剪影 + 宠物装扮色点。只依赖 deskSkins 与 SkinSetDef。
 */

import {
  deskSkins,
  keyboardShapeProfile,
  type DeskMatPalette,
  type DeskSkinId,
  type DeskMouseShape,
  type DeskStandeeFrame,
} from './deskSkins';
import { lookFromDeskSkin, shade, type DeskLook } from './customDeskSkins';
import { paintDeskMatCanvas } from './deskMatMotifs';
import type { SkinSetDef } from './petOutfits';

/** 立牌图片缓存：同一 data URL 只加载一次，加载完成后回调重绘缩略图。 */
const standeeImgCache = new Map<string, HTMLImageElement>();
function getStandeeImage(src: string, onLoad: () => void): HTMLImageElement | null {
  const cached = standeeImgCache.get(src);
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null;
  const img = new Image();
  img.onload = onLoad;
  img.src = src;
  standeeImgCache.set(src, img);
  return null;
}

function hexToRgbThumb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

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
    // 必须正好 15U：unitW 由「15U + 14 间隙」反推，任何一排多 1U 都会让末尾键溢出外壳。
    { label: 'Ctrl', w: 1.25 }, { label: 'Win', w: 1.25 }, { label: 'Alt', w: 1.25 },
    { label: '', w: 6.25 }, { label: 'Alt', w: 1 }, { label: 'Fn', w: 1 },
    { label: '←', w: 1 }, { label: '↓', w: 1 }, { label: '→', w: 1 },
  ],
];

/**
 * 鼠标缩略图：每种造型用独立轮廓路径，直接体现"形态变了"而不是在椭圆上叠配饰。
 * 轮廓尺寸对齐引擎（52×88 itting 在 translate(58,112) 的局部坐标里），细节做缩略图级简化。
 */
function drawDeskMouseThumb(g: CanvasRenderingContext2D, look: DeskLook): void {
  const shape: DeskMouseShape = look.mouseShape;
  const body = look.mouseBody;
  const border = look.mouseBorder;
  const accent = look.accent;
  g.save();
  g.translate(58, 112);
  g.rotate(0.22);

  // 落影：跟随造型的简单椭圆投影
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath();
  g.ellipse(1.5, 5, 27, 45, 0, 0, Math.PI * 2);
  g.fill();

  const strokeBody = (): void => {
    g.strokeStyle = border;
    g.lineWidth = 1.7;
    g.stroke();
  };
  // 由各造型返回的"可描边轮廓"，保证填充与描边用同一路径
  let trace: () => void = () => g.ellipse(0, 0, 26, 44, 0, 0, Math.PI * 2);

  switch (shape) {
    case 'gift': {
      trace = () => roundRect(g, -23, -30, 46, 60, 7);
      trace(); g.fillStyle = body; g.fill();
      // 十字丝带 + 蝴蝶结（缩略图级）
      g.fillStyle = accent;
      g.fillRect(-23, -6, 46, 7);
      g.fillRect(-5, -30, 10, 60);
      g.beginPath();
      g.ellipse(-9, -33, 8, 5.5, -0.4, 0, Math.PI * 2);
      g.ellipse(9, -33, 8, 5.5, 0.4, 0, Math.PI * 2);
      g.fill();
      trace(); strokeBody();
      break;
    }
    case 'hongbao': {
      trace = () => roundRect(g, -22, -32, 44, 64, 7);
      trace(); g.fillStyle = body; g.fill();
      // 金色封口三角 + 圆印
      g.fillStyle = accent;
      g.beginPath();
      g.moveTo(-22, -32); g.quadraticCurveTo(0, -6, 22, -32); g.closePath(); g.fill();
      g.fillStyle = look.wheel;
      g.beginPath(); g.arc(0, -18, 6, 0, Math.PI * 2); g.fill();
      trace(); strokeBody();
      break;
    }
    case 'basketball': {
      trace = () => { g.beginPath(); g.ellipse(0, -2, 27, 42, 0, 0, Math.PI * 2); };
      trace(); g.fillStyle = body; g.fill();
      g.save(); trace(); g.clip();
      g.strokeStyle = accent; g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(0, -44); g.lineTo(0, 40);
      g.moveTo(-28, -2); g.lineTo(28, -2);
      g.moveTo(-10, -40); g.quadraticCurveTo(-18, -2, -10, 36);
      g.moveTo(10, -40); g.quadraticCurveTo(18, -2, 10, 36);
      g.stroke();
      g.restore();
      trace(); strokeBody();
      break;
    }
    case 'retroball': {
      trace = () => { g.beginPath(); g.ellipse(0, -3, 26, 43, 0, 0, Math.PI * 2); };
      trace(); g.fillStyle = body; g.fill();
      g.fillStyle = shade(body, -0.28);
      g.beginPath(); g.ellipse(0, 13, 15, 11, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = accent;
      g.beginPath(); g.ellipse(0, 13, 11, 8, 0, 0, Math.PI * 2); g.fill();
      trace(); strokeBody();
      break;
    }
    case 'onigiri': {
      trace = () => {
        g.beginPath();
        g.moveTo(-26, 18); g.quadraticCurveTo(-27, 24, -19, 24);
        g.lineTo(19, 24); g.quadraticCurveTo(27, 24, 26, 18);
        g.quadraticCurveTo(14, -18, 5, -27);
        g.quadraticCurveTo(0, -32, -5, -27);
        g.quadraticCurveTo(-14, -18, -26, 18);
        g.closePath();
      };
      trace(); g.fillStyle = body; g.fill();
      // 海苔 + 一枚梅干
      g.fillStyle = shade(look.deck, -0.25);
      roundRect(g, -11, 2, 22, 17, 3); g.fill();
      g.fillStyle = accent;
      g.beginPath(); g.arc(0, -8, 6, 0, Math.PI * 2); g.fill();
      trace(); strokeBody();
      break;
    }
    case 'cassette': {
      // 磁带是横放的扁盒：和竖椭圆明显不同
      trace = () => roundRect(g, -30, -19, 60, 38, 5);
      trace(); g.fillStyle = body; g.fill();
      g.fillStyle = shade(look.deck, 0.1);
      roundRect(g, -24, -12, 48, 20, 3); g.fill();
      g.fillStyle = border;
      g.beginPath(); g.arc(-11, -2, 6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(11, -2, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = accent;
      g.beginPath(); g.arc(-11, -2, 2.6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(11, -2, 2.6, 0, Math.PI * 2); g.fill();
      trace(); strokeBody();
      break;
    }
    case 'pumpkin': {
      trace = () => { g.beginPath(); g.ellipse(0, -1, 27, 42, 0, 0, Math.PI * 2); };
      trace(); g.fillStyle = body; g.fill();
      g.save(); trace(); g.clip();
      g.strokeStyle = shade(accent, -0.12); g.lineWidth = 1.6;
      for (const dx of [-18, -9, 9, 18]) {
        g.beginPath(); g.moveTo(dx, -42); g.quadraticCurveTo(dx * 2.1, -1, dx, 41); g.stroke();
      }
      g.restore();
      // 顶部小蒂
      g.fillStyle = shade(look.deck, -0.2);
      roundRect(g, -2.5, -46, 5, 8, 2); g.fill();
      trace(); strokeBody();
      break;
    }
    case 'oval':
    default: {
      trace();
      g.fillStyle = body;
      g.fill();
      // 中缝 + 彩色滚轮
      g.strokeStyle = 'rgba(36,36,41,0.24)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, 42); g.lineTo(0, 2); g.stroke();
      g.fillStyle = look.wheel;
      roundRect(g, -3.4, 3, 6.8, 16, 3.4); g.fill();
      trace(); strokeBody();
      break;
    }
  }
  g.restore();
}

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

  // 桌垫：跟随纹样 / 底色 / 自上传图案；'none' 时退回一层浅底。
  if (look.matMotif !== 'none') {
    const mat: DeskMatPalette = {
      base: look.matBase,
      edge: shade(look.matBase, -0.12),
      motif: look.matMotif,
      motifColors: [look.accent, shade(look.deck, 0.24), shade(look.key, -0.06)],
      ...(look.artImage ? { artImage: look.artImage } : {}),
    };
    g.save();
    g.translate(14, 22);
    paintDeskMatCanvas(g, 452, 178, mat);
    g.restore();
  } else {
    g.fillStyle = '#eee9de';
    roundRect(g, 14, 22, 452, 178, 12);
    g.fill();
    g.strokeStyle = '#ddd6c8';
    g.lineWidth = 1.2;
    g.stroke();
  }

  // 鼠标：按 mouseShape 画各自的真实轮廓（不是固定椭圆 + 贴纸），与 2D/3D 引擎一致。
  drawDeskMouseThumb(g, look);

  // 键盘几何（立牌与键盘共用）
  const kbProfile = keyboardShapeProfile(look.keyboardShape);
  const kx = 112;
  const ky = 50;
  const kw = 340;
  const kh = 128;

  // 亚克力立牌：立在键盘后方左右角，下半截被键盘挡住（与 2D/3D 引擎一致）。
  if (look.standee) {
    const img = getStandeeImage(look.standee.image, () => drawDeskLookThumb(canvas, look));
    const sw = 46;
    const sh = 76;
    const sx = look.standee.side === 'left' ? kx + 18 : kx + kw - 18 - sw;
    const sy = ky - 30;
    g.save();
    // 亚克力底座斜面
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.beginPath();
    g.moveTo(sx + sw * 0.5 - 14, sy + sh);
    g.lineTo(sx + sw * 0.5 + 14, sy + sh);
    g.lineTo(sx + sw * 0.5 + 20, sy + sh + 8);
    g.lineTo(sx + sw * 0.5 - 20, sy + sh + 8);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.62)';
    g.lineWidth = 1;
    g.stroke();
    // 立牌板：透明亚克力质感 + 画框描边
    g.fillStyle = 'rgba(255,255,255,0.30)';
    roundRect(g, sx, sy, sw, sh, 8);
    g.fill();
    const frameColor: Record<DeskStandeeFrame, string | null> = {
      none: null,
      round: 'rgba(255,255,255,0.85)',
      heart: '#f472b6',
      bubble: '#38bdf8',
      photo: '#fefce8',
    };
    const fc = frameColor[look.standee.frame];
    if (fc) {
      g.strokeStyle = fc;
      g.lineWidth = look.standee.frame === 'photo' ? 5 : 2.4;
      roundRect(g, sx + 2, sy + 2, sw - 4, sh - 4, look.standee.frame === 'photo' ? 3 : 7);
      g.stroke();
    }
    if (img) {
      const pad = look.standee.frame === 'none' ? 3 : look.standee.frame === 'photo' ? 8 : 5;
      const boxW = sw - pad * 2;
      const boxH = sh - pad * 2;
      const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
      const iw = img.naturalWidth * scale;
      const ih = img.naturalHeight * scale;
      g.drawImage(img, sx + (sw - iw) / 2, sy + (sh - ih) / 2, iw, ih);
    }
    g.restore();
  }

  // 键盘：底壳 + 定位板 + 五排独立键帽。圆角随键盘形态变化，体现真实轮廓差异。
  const shellR = kbProfile.shellRadius * (9 / 6.5);
  const plateR = kbProfile.plateRadius * (6 / 3.5);
  const capR = kbProfile.capRadius * (2.4 / 1.8);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  roundRect(g, kx + 2, ky + 6, kw, kh, shellR);
  g.fill();
  g.fillStyle = look.base;
  roundRect(g, kx, ky, kw, kh, shellR);
  g.fill();
  g.strokeStyle = shade(look.base, 0.16);
  g.lineWidth = 1.4;
  g.stroke();
  g.fillStyle = look.deck;
  roundRect(g, kx + 5, ky + 5, kw - 10, kh - 12, plateR);
  g.fill();

  // 腕托：键盘下方同色托板
  if (look.wristRest) {
    g.fillStyle = shade(look.deck, 0.06);
    roundRect(g, kx + 12, ky + kh - 2, kw - 24, 12, 6);
    g.fill();
    g.strokeStyle = shade(look.deck, -0.14);
    g.lineWidth = 1;
    g.stroke();
  }

  const gap = 2.4;
  const innerW = kw - 18;
  const unitW = (innerW - gap * 14) / 15;
  const keyH = (kh - 18 - gap * 4) / 5;
  const keyBorder = shade(look.key, -0.22);
  // 分体：中缝位置 + 右半键帽整体右移，与 2D/3D 引擎的 split 行为一致。
  const splitU = look.split ? Math.floor(15 * 0.62) : -1;
  const splitPx = look.split ? 9 : 0;
  const splitX = kx + 9 + splitU * (unitW + gap);
  // 裁剪到外壳内沿：即便将来某排键位又多算单位，也不会再突出黑框。
  g.save();
  roundRect(g, kx + 4, ky + 4, kw - 8, kh - 10, shellR);
  g.clip();
  for (let row = 0; row < DESK_KEY_ROWS.length; row += 1) {
    let x = kx + 9;
    const y = ky + 9 + row * (keyH + gap);
    for (const key of DESK_KEY_ROWS[row]) {
      const keyCenterU = x - (kx + 9) + (key.w * (unitW + gap)) / 2;
      const keyW = key.w * unitW + (key.w - 1) * gap;
      // 右半键帽右移，给中缝让位
      const drawX = look.split && keyCenterU > splitU * (unitW + gap) ? x + splitPx : x;
      const top = key.accent ? look.accent : look.key;
      const capDrop = kbProfile.capDrop * (2.2 / 1.4);
      g.fillStyle = shade(top, -0.16);
      roundRect(g, drawX, y, keyW, keyH, capR);
      g.fill();
      g.fillStyle = top;
      roundRect(g, drawX, y, keyW, keyH - capDrop, capR);
      g.fill();
      g.strokeStyle = keyBorder;
      g.lineWidth = 0.65;
      g.stroke();
      if (key.label) {
        g.fillStyle = look.darkText || key.accent ? 'rgba(36,36,41,0.78)' : 'rgba(224,230,235,0.82)';
        g.font = `600 ${key.label.length <= 2 ? 5.8 : 4.2}px -apple-system, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(key.label, drawX + keyW / 2, y + keyH / 2 - 0.8);
      }
      x += keyW + gap;
    }
  }
  g.restore();

  // 灯光效果示意（静态快照）：极光光带 / 灯串 / 霓虹描边 / 敲击光斑 / 粒子。
  if (look.lighting && look.lighting.effect !== 'off') {
    const lt = look.lighting;
    const tint = lt.color;
    const alpha = 0.5 * Math.min(1.3, lt.intensity);
    g.save();
    g.globalCompositeOperation = 'lighter';
    if (lt.effect === 'aurora') {
      const wave = g.createLinearGradient(kx + 10, ky, kx + kw - 10, ky + kh);
      wave.addColorStop(0, 'rgba(56, 224, 200, 0)');
      wave.addColorStop(0.5, `rgba(56, 224, 200, ${0.24 * lt.intensity})`);
      wave.addColorStop(1, 'rgba(56, 224, 200, 0)');
      g.fillStyle = wave;
      roundRect(g, kx + 6, ky + 6, kw - 12, kh - 12, plateR);
      g.fill();
    } else if (lt.effect === 'leds') {
      const count = 11;
      for (let i = 0; i < count; i += 1) {
        const lx = kx + 16 + ((kw - 32) * i) / (count - 1);
        const ly = ky + kh - 7;
        const breathe = 0.5 + 0.5 * Math.sin(i * 0.55 + 1.2);
        g.globalAlpha = (0.3 + 0.6 * breathe) * Math.min(1.2, lt.intensity);
        g.fillStyle = tint;
        g.beginPath();
        g.arc(lx, ly, 2.4, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    } else if (lt.effect === 'neon') {
      g.strokeStyle = tint;
      g.lineWidth = 2;
      g.globalAlpha = 0.8;
      roundRect(g, kx + 1.5, ky + 1.5, kw - 3, kh - 3, shellR);
      g.stroke();
      g.globalAlpha = 0.4;
      g.fillStyle = tint;
      g.beginPath();
      g.ellipse(kx + kw / 2, ky + kh + 8, kw * 0.42, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    } else if (lt.effect === 'bubbles' || lt.effect === 'petals') {
      g.fillStyle = tint;
      for (const [bx, by, r] of [[kx + 60, ky + 8, 3.2], [kx + 250, ky - 6, 2.6], [kx + 400, ky + 18, 3.6]] as const) {
        g.globalAlpha = 0.5;
        g.beginPath();
        g.arc(bx, by, r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    if (lt.effect !== 'bubbles' && lt.effect !== 'petals') {
      // 敲击光斑示意：亮起一枚键
      const hx = kx + kw * 0.62;
      const hy = ky + kh * 0.55;
      const grad = g.createRadialGradient(hx, hy, 0, hx, hy, 34);
      const rgb = hexToRgbThumb(tint);
      grad.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`);
      grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      g.fillStyle = grad;
      g.fillRect(hx - 34, hy - 34, 68, 68);
    }
    g.restore();
  }

  // 分体缝隙 + 螺旋航空线：画在键帽之上，确保可见（此前画在键帽下面被完全盖住）。
  if (look.split) {
    g.save();
    g.fillStyle = shade(look.base, -0.5);
    g.fillRect(splitX - splitPx / 2, ky + 5, splitPx, kh - 12);
    g.strokeStyle = look.accent;
    g.lineWidth = 1.1;
    const coilTop = ky + 11;
    const coilBot = ky + kh - 13;
    for (let i = 0; i < 8; i += 1) {
      const y = coilTop + ((coilBot - coilTop) * i) / 7;
      g.beginPath();
      g.ellipse(splitX, y, splitPx * 0.42, 2.6, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
}

/** 键盘广场卡片大图：任意内置/自捏皮肤都走同一套参考绘制。 */
export function drawDeskSkinThumb(canvas: HTMLCanvasElement, id: DeskSkinId): void {
  drawDeskLookThumb(canvas, lookFromDeskSkin(id));
}
