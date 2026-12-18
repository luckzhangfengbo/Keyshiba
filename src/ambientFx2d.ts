/**
 * 2D 环境氛围的画法：粒子、桌垫积雪层、爪印。
 *
 * 和 3D 版共用同一个 AmbientSim（归一化坐标），这里按逻辑像素画：
 * 雪是圆点、雨是斜线、浮尘和萤火虫用 lighter 叠加发光、花瓣按季节换形状。
 * 积雪是一张离屏画布，猫爪踩过的地方用 destination-out 抠掉，就是爪印。
 */

import type { AmbientParticle, AmbientParticleKind, PawPrint } from './ambientFx';
import type { PetalSeason } from './deskScene';

/** 画一批粒子；front = 只画“在猫前面”的那一半。 */
export function drawAmbientParticles2d(
  g: CanvasRenderingContext2D,
  particles: readonly AmbientParticle[],
  w: number,
  h: number,
  season: PetalSeason,
  time: number,
  front: boolean,
): void {
  let lighter = false;
  for (const p of particles) {
    const isFront = p.seed >= 0.5;
    if (isFront !== front) continue;
    const x = p.x * w;
    const y = p.y * h;
    const wantLighter = p.kind === 'dust' || p.kind === 'firefly';
    if (wantLighter !== lighter) {
      g.globalCompositeOperation = wantLighter ? 'lighter' : 'source-over';
      lighter = wantLighter;
    }
    switch (p.kind) {
      case 'snow': {
        g.fillStyle = `rgba(255,255,255,${(0.6 + 0.4 * p.size).toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, 1.3 + p.size * 1.5, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case 'rain': {
        // 中等深浅的蓝灰色：浅色和深色壁纸上都看得见
        g.strokeStyle = `rgba(127,151,184,${(0.42 + 0.26 * p.seed).toFixed(3)})`;
        g.lineWidth = 1.5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 2, y - 17);
        g.stroke();
        break;
      }
      case 'dust': {
        const a = 0.14 + 0.36 * (0.5 + 0.5 * Math.sin(time * 1.4 + p.phase));
        g.fillStyle = `rgba(255,243,214,${a.toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, 1.3 + p.size * 1.5, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case 'firefly': {
        const blink = 0.5 + 0.5 * Math.sin(time * 1.7 + p.phase);
        const a = 0.08 + 0.92 * blink * blink * blink;
        const r = 2.1 + p.size * 2 * (0.6 + 0.4 * blink);
        g.fillStyle = `rgba(216,255,138,${(a * 0.4).toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, r * 2.8, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = `rgba(245,255,200,${a.toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        break;
      }
      case 'petal': {
        g.save();
        g.translate(x, y);
        g.rotate(p.rot);
        if (season === 'sakura') {
          g.fillStyle = '#ff9ec3';
          g.beginPath();
          g.moveTo(0, -5.2);
          g.bezierCurveTo(5, -4, 5, 3.6, 0, 5.2);
          g.bezierCurveTo(-5, 3.6, -5, -4, 0, -5.2);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.6)';
          g.beginPath();
          g.ellipse(-1.3, 0.3, 1.4, 2.1, 0.2, 0, Math.PI * 2);
          g.fill();
        } else if (season === 'leaf') {
          g.fillStyle = '#e08a3c';
          g.beginPath();
          g.moveTo(0, -4.6);
          g.quadraticCurveTo(4.4, 0, 0, 4.6);
          g.quadraticCurveTo(-4.4, 0, 0, -4.6);
          g.fill();
          g.strokeStyle = 'rgba(120,60,20,0.55)';
          g.lineWidth = 0.7;
          g.beginPath();
          g.moveTo(0, -3.6);
          g.lineTo(0, 3.6);
          g.stroke();
        } else {
          g.fillStyle = '#a9dd8f';
          g.beginPath();
          g.moveTo(0, -4.4);
          g.quadraticCurveTo(3.8, 0, 0, 4.4);
          g.quadraticCurveTo(-3.8, 0, 0, -4.4);
          g.fill();
        }
        g.restore();
        break;
      }
    }
  }
  if (lighter) g.globalCompositeOperation = 'source-over';
}

export function ambientKindsOn(list: readonly AmbientParticle[]): AmbientParticleKind[] {
  const out: AmbientParticleKind[] = [];
  for (const p of list) if (!out.includes(p.kind)) out.push(p.kind);
  return out;
}

/** 桌垫积雪层：一张离屏画布，雪越多白点越密，爪印是抠掉的透明洞。 */
export class SnowLayer2d {
  private canvas: HTMLCanvasElement | null = null;
  private key = '';
  private painted = -1;
  private printCount = -1;
  private printAge = -1;
  private rectW = 0;
  private rectH = 0;

  /** 爪印坐标使用积雪层自身的像素坐标（0..rectW, 0..rectH）。 */
  paint(
    cover: number,
    rectW: number,
    rectH: number,
    prints: readonly PawPrint[],
    printMapper: (pr: PawPrint) => { x: number; y: number; angle: number } | null,
    feather = false,
  ): void {
    const scale = 2;
    const key = `${Math.round(rectW)}x${Math.round(rectH)}`;
    this.rectW = rectW;
    this.rectH = rectH;
    if (!this.canvas || key !== this.key) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = Math.max(8, Math.round(rectW * scale));
      this.canvas.height = Math.max(8, Math.round(rectH * scale));
      this.key = key;
      this.painted = -1;
    }
    const lastAge = prints.length ? prints[prints.length - 1].age : 0;
    const dirty = Math.abs(cover - this.painted) > 0.02 || prints.length !== this.printCount || Math.abs(lastAge - this.printAge) > 2;
    if (!dirty && this.painted >= 0) return;
    this.painted = cover;
    this.printCount = prints.length;
    this.printAge = lastAge;
    const g = this.canvas.getContext('2d')!;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.clearRect(0, 0, W, H);
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const w = W / scale;
    const h = H / scale;
    g.fillStyle = `rgba(236,242,250,${((feather ? 0.5 : 0.16) * cover).toFixed(3)})`;
    g.fillRect(0, 0, w, h);
    let seed = 20241218;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const total = Math.round((w * h) / (feather ? 14 : 26));
    const count = Math.floor(total * Math.pow(cover, 0.8));
    for (let i = 0; i < total; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.5 + rand() * 1.1;
      const a = 0.35 + rand() * 0.5;
      if (i >= count) continue;
      g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'destination-out';
    for (const pr of prints) {
      const at = printMapper(pr);
      if (!at) continue;
      const k = Math.min(1, (pr.keep ? cover : pr.cover) / 0.35) * (pr.keep ? 1 : Math.max(0, 1 - pr.age / 90));
      if (k <= 0.01) continue;
      g.save();
      g.translate(at.x, at.y);
      g.rotate(at.angle);
      g.fillStyle = `rgba(0,0,0,${(0.85 * k).toFixed(3)})`;
      g.beginPath();
      g.ellipse(0, 3.6, 4.6, 3.6, 0, 0, Math.PI * 2);
      g.fill();
      for (const [tx, ty, tr] of [
        [-3.8, -2.8, 1.9],
        [0, -4.4, 2],
        [3.8, -2.8, 1.9],
      ]) {
        g.beginPath();
        g.arc(tx, ty, tr, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.globalCompositeOperation = 'source-over';
    if (feather) {
      // 没有桌垫：雪地贴着键盘铺，四边渐隐，透明桌面上看不到生硬的矩形边界
      const band = (x0: number, y0: number, x1: number, y1: number, m: number): void => {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const u = Math.min(0.45, m / len);
        const grad = g.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(u, 'rgba(0,0,0,1)');
        grad.addColorStop(1 - u, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      };
      g.globalCompositeOperation = 'destination-in';
      band(0, 0, w, 0, 5);
      band(0, 0, 0, h, 5);
      g.globalCompositeOperation = 'source-over';
    }
  }

  draw(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    if (!this.canvas || this.painted <= 0.004) return;
    g.drawImage(this.canvas, x, y, w, h);
  }
}
