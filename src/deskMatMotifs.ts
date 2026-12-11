/**
 * 主题桌垫的 2D 程序化绘制（catEngine 桌垫缓存与 keyboard3d 桌垫贴图共用）。
 *
 * 在给定画布上绘制：圆角垫底（支持渐变）+ 包边 + 各主题程序化纹样。
 * 画布坐标系：(0,0)-(w,h)，调用方负责画布尺寸与缩放。
 */

import type { DeskMatMotif, DeskMatPalette } from './deskSkins';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRectPath(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h - r);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

function drawSnowflake(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 1.6;
  for (let a = 0; a < 6; a++) {
    const ang = (a * Math.PI) / 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    g.stroke();
  }
}

function drawPetals(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, rot: number, color: string): void {
  g.fillStyle = color;
  for (const a of [0, 72, 144, 216, 288]) {
    g.beginPath();
    g.ellipse(
      cx + Math.cos(((a + rot) * Math.PI) / 180) * r * 0.62,
      cy + Math.sin(((a + rot) * Math.PI) / 180) * r * 0.62,
      r * 0.4,
      r * 0.2,
      ((a + rot) * Math.PI) / 180,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
}

function drawHex(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let a = 0; a < 6; a++) {
    const ang = (a * Math.PI) / 3 + Math.PI / 6;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (a === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.stroke();
}

function drawCloud(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(cx - r * 0.6, cy, r * 0.5, Math.PI * 0.4, Math.PI * 1.6);
  g.arc(cx + r * 0.15, cy - r * 0.22, r * 0.55, Math.PI * 1.05, Math.PI * 2.35);
  g.arc(cx + r * 0.85, cy, r * 0.42, Math.PI * 1.35, Math.PI * 0.7);
  g.stroke();
}

/** 已解码的自上传桌垫图案缓存（data URL → image）。 */
const deskArtCache = new Map<string, HTMLImageElement>();
const deskArtPending = new Map<string, (() => void)[]>();

/** 取已解码的图案；未解码完返回 null。 */
export function getDeskArt(src: string | undefined): HTMLImageElement | null {
  if (!src) return null;
  const img = deskArtCache.get(src);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

/** 缓存键片段：图案是否已就绪，供引擎在图片解码后使缓存失效。 */
export function deskArtKey(src: string | undefined): string {
  return src ? (getDeskArt(src) ? '1' : '0') : '';
}

/** 预解码图案；就绪后回调（用于让引擎重建桌垫）。 */
export function primeDeskArt(src: string, done?: () => void): void {
  if (getDeskArt(src)) {
    done?.();
    return;
  }
  const waiting = deskArtPending.get(src);
  if (waiting) {
    if (done) waiting.push(done);
    return;
  }
  const img = new Image();
  deskArtPending.set(src, done ? [done] : []);
  img.onload = () => {
    deskArtCache.set(src, img);
    for (const cb of deskArtPending.get(src) ?? []) cb();
    deskArtPending.delete(src);
  };
  img.onerror = () => {
    deskArtPending.delete(src);
  };
  img.src = src;
}

/** 绘制完整桌垫（底色 + 包边 + 纹样）。w/h 为垫子逻辑尺寸。 */
export function paintDeskMatCanvas(g: CanvasRenderingContext2D, w: number, h: number, mat: DeskMatPalette): void {
  // 底色（支持渐变）+ 包边
  if (mat.baseGradient) {
    const lg = g.createLinearGradient(0, 0, w, h);
    lg.addColorStop(0, mat.baseGradient[0]);
    lg.addColorStop(1, mat.baseGradient[1]);
    g.fillStyle = lg;
  } else {
    g.fillStyle = mat.base;
  }
  // 内缩 2px：4px 包边描边原本一半落在画布外，看起来像桌垫边缘缺了一条边
  const edgeInset = 2;
  roundRectPath(g, edgeInset, edgeInset, w - edgeInset * 2, h - edgeInset * 2, 14);
  g.fill();
  g.strokeStyle = mat.edge;
  g.lineWidth = 4;
  g.stroke();

  // 程序化纹样（固定种子，保证每帧/每次重绘稳定）
  g.save();
  roundRectPath(g, 4, 4, w - 8, h - 8, 11);
  g.clip();

  // 自上传桌垫图案：cover 铺满，压低透明度让键鼠仍是视觉重心
  const art = getDeskArt(mat.artImage);
  if (art) {
    const scale = Math.max(w / art.naturalWidth, h / art.naturalHeight);
    const dw = art.naturalWidth * scale;
    const dh = art.naturalHeight * scale;
    g.save();
    g.globalAlpha = 0.55;
    g.drawImage(art, (w - dw) / 2, (h - dh) / 2, dw, dh);
    g.restore();
  }

  const seeds = mat.motifColors;
  const rand = mulberry32(
    [...mat.motif, ...seeds.join('')].reduce((acc, ch) => acc + ch.charCodeAt(0), 7),
  );
  const motif: DeskMatMotif = mat.motif;

  if (motif === 'snow') {
    for (let i = 0; i < 26; i++) {
      drawSnowflake(g, rand() * w, rand() * h, 3 + rand() * 5, seeds[i % seeds.length] ?? '#ffffff');
    }
    // 右下角小雪人
    const smX = w - 34;
    const smY = h - 40;
    g.fillStyle = 'rgba(255, 255, 255, 0.95)';
    g.beginPath();
    g.ellipse(smX, smY + 8, 13, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(smX, smY - 10, 8.5, 7.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2b2b28';
    for (const [ex, ey] of [
      [smX - 2.8, smY - 12],
      [smX + 2.8, smY - 12],
    ] as const) {
      g.beginPath();
      g.ellipse(ex, ey, 1.2, 1.2, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#e8862c';
    g.beginPath();
    g.moveTo(smX - 2.4, smY - 9.5);
    g.lineTo(smX + 2.4, smY - 8.2);
    g.lineTo(smX - 2.4, smY - 7.2);
    g.closePath();
    g.fill();
  } else if (motif === 'spooky') {
    // 南瓜之夜：四角蛛网 + 散落小南瓜 + 弯月与蝙蝠剪影
    const web = (cx: number, cy: number, radius: number, fx: number, fy: number): void => {
      g.save();
      g.translate(cx, cy);
      g.scale(fx, fy);
      g.strokeStyle = seeds[0] ?? '#b98be0';
      g.globalAlpha = 0.45;
      g.lineWidth = 1.1;
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI * 0.5;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
        g.stroke();
      }
      for (const rr of [0.38, 0.68, 0.94]) {
        g.beginPath();
        g.arc(0, 0, radius * rr, 0, Math.PI * 0.5);
        g.stroke();
      }
      g.restore();
      g.globalAlpha = 1;
    };
    web(8, 8, Math.min(w, h) * 0.36, 1, 1);
    web(w - 8, h - 8, Math.min(w, h) * 0.3, -1, -1);
    // 小南瓜：橙色瓜身 + 纵向瓜棱 + 深色小梗
    for (let i = 0; i < 7; i++) {
      const px = 26 + rand() * (w - 52);
      const py = 22 + rand() * (h - 44);
      const pr = 5 + rand() * 4;
      g.fillStyle = seeds[1] ?? '#e8792b';
      g.globalAlpha = 0.9;
      g.beginPath();
      g.ellipse(px, py, pr, pr * 0.82, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(43, 26, 16, 0.5)';
      g.lineWidth = 1;
      for (const k of [-0.34, 0.34]) {
        g.beginPath();
        g.moveTo(px + pr * k, py - pr * 0.68);
        g.quadraticCurveTo(px + pr * k * 0.3, py, px + pr * k, py + pr * 0.68);
        g.stroke();
      }
      g.strokeStyle = seeds[2] ?? '#f3e7ce';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(px, py - pr * 0.75);
      g.lineTo(px + 1.6, py - pr * 1.25);
      g.stroke();
    }
    // 弯月：骨白圆 + 垫底色小圆挖出月牙
    const moonX = w * 0.8;
    const moonY = h * 0.22;
    const moonR = Math.min(w, h) * 0.078;
    g.fillStyle = seeds[2] ?? '#f3e7ce';
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = mat.base;
    g.beginPath();
    g.arc(moonX + moonR * 0.55, moonY - moonR * 0.35, moonR * 0.88, 0, Math.PI * 2);
    g.fill();
    // 蝙蝠剪影
    const bat = (bx: number, by: number, s: number): void => {
      g.fillStyle = seeds[0] ?? '#b98be0';
      g.globalAlpha = 0.75;
      g.beginPath();
      g.moveTo(bx, by);
      g.quadraticCurveTo(bx - s * 0.6, by - s * 0.55, bx - s, by + s * 0.1);
      g.quadraticCurveTo(bx - s * 0.52, by + s * 0.16, bx - s * 0.44, by + s * 0.46);
      g.quadraticCurveTo(bx - s * 0.18, by + s * 0.18, bx, by + s * 0.3);
      g.quadraticCurveTo(bx + s * 0.18, by + s * 0.18, bx + s * 0.44, by + s * 0.46);
      g.quadraticCurveTo(bx + s * 0.52, by + s * 0.16, bx + s, by + s * 0.1);
      g.quadraticCurveTo(bx + s * 0.6, by - s * 0.55, bx, by);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
    };
    bat(w * 0.36, h * 0.16, 9);
    bat(w * 0.56, h * 0.3, 6.5);
    bat(w * 0.2, h * 0.72, 7.5);
  } else if (motif === 'petals') {
    for (let i = 0; i < 22; i++) {
      drawPetals(g, rand() * w, rand() * h, 5 + rand() * 4, rand() * 360, seeds[i % seeds.length]);
    }
  } else if (motif === 'hex') {
    const hr = 15;
    const stepX = hr * 1.73;
    const stepY = hr * 1.5;
    for (let row = 0; row * stepY < h + stepY; row++) {
      for (let col = 0; col * stepX < w + stepX; col++) {
        drawHex(g, col * stepX + (row % 2 ? stepX / 2 : 0), row * stepY, hr, seeds[(row + col) % seeds.length]);
      }
    }
  } else if (motif === 'dots') {
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 14; col++) {
        g.fillStyle = seeds[(row * 3 + col) % seeds.length];
        g.beginPath();
        g.ellipse((col + (row % 2 ? 0.5 : 0)) * (w / 13), row * (h / 11), 3.2, 3.2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (motif === 'bento') {
    g.fillStyle = 'rgba(42, 110, 110, 0.34)';
    const cols = 4;
    const rows = 3;
    for (let c = 1; c < cols; c++) {
      const x = (w / cols) * c;
      roundRectPath(g, x - 1, 10, 2, h - 20, 1);
      g.fill();
    }
    for (let r = 1; r < rows; r++) {
      const y = (h / rows) * r;
      roundRectPath(g, 10, y - 1, w - 20, 2, 1);
      g.fill();
    }
    for (let i = 0; i < 10; i++) {
      g.fillStyle = seeds[i % seeds.length];
      g.beginPath();
      g.ellipse(14 + rand() * (w - 28), 14 + rand() * (h - 28), 3.4, 3.4, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (motif === 'clouds') {
    for (let i = 0; i < 14; i++) {
      drawCloud(g, rand() * w, rand() * h, 8 + rand() * 9, seeds[i % seeds.length]);
    }
    for (let i = 0; i < 16; i++) {
      g.fillStyle = seeds[(i + 1) % seeds.length];
      g.beginPath();
      g.ellipse(rand() * w, rand() * h, 2.6, 2.6, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (motif === 'deepsea') {
    // 深海夜航：星点 + 星座连线 + 鲸鱼剪影 + 发光浮游生物
    for (let i = 0; i < 70; i++) {
      g.fillStyle = seeds[1] ?? '#f2f0e6';
      g.globalAlpha = 0.25 + rand() * 0.65;
      g.beginPath();
      g.arc(rand() * w, rand() * h, 0.8 + rand() * 1.6, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // 两条星座连线（荧光青）
    const drawConstellation = (pts: [number, number][]) => {
      g.strokeStyle = seeds[0] ?? '#37f5d8';
      g.lineWidth = 1.2;
      g.globalAlpha = 0.65;
      g.beginPath();
      pts.forEach(([px, py], idx) => (idx ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
      g.fillStyle = seeds[0] ?? '#37f5d8';
      for (const [px, py] of pts) {
        g.beginPath();
        g.arc(px, py, 2.2, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    };
    drawConstellation([
      [w * 0.08, h * 0.2],
      [w * 0.17, h * 0.3],
      [w * 0.28, h * 0.24],
      [w * 0.34, h * 0.38],
      [w * 0.24, h * 0.46],
    ]);
    drawConstellation([
      [w * 0.66, h * 0.62],
      [w * 0.75, h * 0.7],
      [w * 0.87, h * 0.66],
      [w * 0.92, h * 0.78],
    ]);
    // 鲸鱼剪影（右下，比背景略亮）
    const whaleX = w * 0.62;
    const whaleY = h * 0.24;
    const whaleR = Math.min(w, h) * 0.16;
    g.fillStyle = 'rgba(55, 245, 216, 0.14)';
    g.beginPath();
    g.ellipse(whaleX, whaleY, whaleR, whaleR * 0.52, -0.12, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(whaleX - whaleR * 0.94, whaleY - whaleR * 0.1);
    g.quadraticCurveTo(whaleX - whaleR * 1.3, whaleY - whaleR * 0.6, whaleX - whaleR * 0.78, whaleY - whaleR * 0.52);
    g.quadraticCurveTo(whaleX - whaleR * 0.92, whaleY - whaleR * 0.24, whaleX - whaleR * 0.94, whaleY - whaleR * 0.1);
    g.fill();
    // 发光浮游生物
    for (let i = 0; i < 12; i++) {
      const fx = rand() * w;
      const fy = rand() * h;
      const fr = 2 + rand() * 3.4;
      const grd = g.createRadialGradient(fx, fy, 0, fx, fy, fr * 3);
      grd.addColorStop(0, seeds[0] ?? '#37f5d8');
      grd.addColorStop(1, 'rgba(55, 245, 216, 0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(fx, fy, fr * 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = seeds[2] ?? 'rgba(55, 245, 216, 0.9)';
      g.beginPath();
      g.arc(fx, fy, fr * 0.7, 0, Math.PI * 2);
      g.fill();
    }
  } else if (motif === 'grape') {
    // 葡萄苏打：上升气泡 + 冰块高光 + 波点
    for (let i = 0; i < 34; i++) {
      const bx = rand() * w;
      const by = rand() * h;
      const br = 2 + rand() * 7;
      g.strokeStyle = seeds[0] ?? '#c9a6f2';
      g.globalAlpha = 0.35 + rand() * 0.4;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(bx, by, br, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = seeds[1] ?? '#f6f2ff';
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(bx - br * 0.35, by - br * 0.35, br * 0.28, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
    // 冰块（斜置圆角方块高光）
    for (let i = 0; i < 5; i++) {
      const ix = rand() * (w - 60) + 30;
      const iy = rand() * (h - 60) + 30;
      const ir = 12 + rand() * 10;
      g.save();
      g.translate(ix, iy);
      g.rotate(rand() * Math.PI);
      g.fillStyle = 'rgba(246, 242, 255, 0.16)';
      roundRectPath(g, -ir, -ir * 0.7, ir * 2, ir * 1.4, 4);
      g.fill();
      g.strokeStyle = seeds[2] ?? 'rgba(201, 166, 242, 0.6)';
      g.lineWidth = 1.2;
      roundRectPath(g, -ir, -ir * 0.7, ir * 2, ir * 1.4, 4);
      g.stroke();
      g.restore();
    }
  } else if (motif === 'grid') {
    g.strokeStyle = 'rgba(93, 67, 126, 0.4)';
    g.lineWidth = 1.2;
    const cell = 26;
    for (let x = 0; x < w + cell; x += cell) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h + cell; y += cell) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    const pink = seeds[1] ?? '#e58aa0';
    g.strokeStyle = pink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, h * 0.62);
    g.lineTo(w, h * 0.62);
    g.stroke();
    g.fillStyle = pink;
    g.beginPath();
    g.arc(w * 0.78, h * 0.3, 14, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = seeds[2] ?? 'rgba(255, 255, 255, 0.75)';
    for (let i = 0; i < 3; i++) {
      g.fillRect(w * 0.78 - 16, h * 0.3 - 4 + i * 5, 32, 2);
    }
  }
  g.restore();
}
