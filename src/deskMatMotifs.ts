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
