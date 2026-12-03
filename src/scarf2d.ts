/**
 * KeyShiba 2D 针织小围巾渲染器。
 *
 * 取代原项目的「项圈 + 铃铛 + 小鱼干名牌」挂饰：围巾随皮肤 accent 色变化，
 * 末端保留轻微惯性与摆动，脖子处带针织罗纹与流苏。
 * 公共 API 保持与旧挂饰类一致，便于上层设置链路平滑过渡。
 */

import { DEFAULT_CAT_NAME_TAG, type CatNameTagConfig } from './catNameTag';

export interface NameTagHitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function shade(hex: string, factor: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const v = m[1];
  const c = [0, 2, 4].map((i) =>
    Math.max(0, Math.min(255, Math.round(parseInt(v.slice(i, i + 2), 16) * factor))));
  return `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export class Scarf2D {
  // 保留配置结构以兼容上层设置链路；围巾绘制只取 accent 色。
  private config: CatNameTagConfig = { ...DEFAULT_CAT_NAME_TAG };
  private swingAngle = 0;
  private swingVel = 0;
  private prevNeckX = 0;
  private hasPrevNeck = false;

  public setConfig(config: Partial<CatNameTagConfig>): void {
    this.config = { ...this.config, ...config };
  }

  public getConfig(): Readonly<CatNameTagConfig> {
    return this.config;
  }

  /** 围巾常显，不再受旧名牌开关控制。 */
  public isCollarActive(): boolean {
    return true;
  }

  /** 围巾不响应点击（旧名牌交互已移除）。 */
  public hitTestLogical(_x: number, _y: number): boolean {
    return false;
  }

  public triggerGlint(): void { /* 围巾无高光动画 */ }
  public kick(_impulse: number): void { /* 围巾无铃铛 */ }
  public onTypingImpulse(_dir: number): void { /* 围巾不随每次按键抖动 */ }

  /** 复用旧挂饰的阻尼弹簧数学，让垂下的一角随头部移动自然摆动。 */
  public step(dt: number, neckX: number, scruffSwing: number, scruffAmt: number): void {
    const dx = this.hasPrevNeck ? (neckX - this.prevNeckX) / Math.max(dt, 1 / 240) : 0;
    this.prevNeckX = neckX;
    this.hasPrevNeck = true;
    const target = Math.max(-0.42, Math.min(0.42, -dx * 0.0016 + scruffSwing * scruffAmt * 0.34));
    const w = Math.PI * 2 * 2.4;
    const damp = 0.36;
    this.swingVel += (w * w * (target - this.swingAngle) - 2 * damp * w * this.swingVel) * dt;
    this.swingAngle += this.swingVel * dt;
  }

  public drawScarf(
    ctx: CanvasRenderingContext2D,
    neckX: number,
    neckY: number,
    neckHalfW: number,
    headTilt: number,
    accentColor: string,
  ): void {
    const accent = /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : '#F59E42';
    const dark = shade(accent, 0.62);
    const light = shade(accent, 1.18);

    ctx.save();
    ctx.translate(neckX, neckY);
    ctx.rotate(headTilt * 0.32);

    const rx = neckHalfW * 0.96;
    const dip = 9;

    const scarfCurve = (offset: number) => {
      ctx.beginPath();
      ctx.moveTo(-rx, offset);
      ctx.quadraticCurveTo(0, dip + 5 + offset, rx, offset);
    };

    // 1) 围巾主体：阴影 + 主色 + 高光
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    scarfCurve(1.6);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 17;
    ctx.stroke();
    scarfCurve(0);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 15;
    ctx.stroke();
    scarfCurve(-0.4);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 12.5;
    ctx.stroke();
    scarfCurve(-3.2);
    ctx.strokeStyle = light;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 2) 针织罗纹：沿弧线短竖线
    const ribs = 15;
    for (let i = 0; i <= ribs; i++) {
      const u = i / ribs;
      const bx = (u * 2 - 1) * rx;
      const by = (1 - (u * 2 - 1) * (u * 2 - 1)) * (dip + 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - 1.5, by - 5);
      ctx.lineTo(bx - 0.5, by + 5);
      ctx.stroke();
    }

    // 3) 垂下的一角（随头部惯性摆动）+ 流苏
    ctx.save();
    ctx.translate(rx * 0.52, dip + 2);
    ctx.rotate(this.swingAngle - headTilt * 0.32);
    ctx.beginPath();
    ctx.moveTo(-8, -2);
    ctx.lineTo(9, -2);
    ctx.lineTo(12, 31);
    ctx.lineTo(1, 37);
    ctx.lineTo(-11, 31);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fill();
    ctx.translate(0, -2);
    ctx.beginPath();
    ctx.moveTo(-8, -2);
    ctx.lineTo(9, -2);
    ctx.lineTo(12, 31);
    ctx.lineTo(1, 37);
    ctx.lineTo(-11, 31);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 针织斜纹
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.4;
    for (let y = 4; y < 30; y += 7) {
      ctx.beginPath();
      ctx.moveTo(-9, y);
      ctx.lineTo(10, y + 5);
      ctx.stroke();
    }
    // 流苏
    ctx.strokeStyle = light;
    ctx.lineWidth = 2;
    for (let fx = -9; fx <= 9; fx += 6) {
      ctx.beginPath();
      ctx.moveTo(fx, 33);
      ctx.lineTo(fx + (fx > 0 ? 1 : -1), 42);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }
}
