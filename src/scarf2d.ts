/**
 * KeyShiba 2D 针织小围巾渲染器。
 *
 * 取代原项目的「项圈 + 铃铛 + 小鱼干名牌」挂饰：
 * - 显隐跟随围巾设置（常驻配饰，大肥鱼除外）；
 * - 颜色跟随围巾设置色（红/蓝/粉/绿），未选色（none）时回退皮肤 accent 色；
 * - 绣字线色与罗纹/流苏装饰色使用固定鱼牌调色板；
 * - 名牌文字（config.name）以绣字形式画在围巾带上；
 * - 围巾可点击（hitTestLogical 命中后由上层切换颜色循环）。
 * 公共 API 保持与旧挂饰类一致，便于上层设置链路平滑过渡。
 */

import {
  getTagFontFamily,
  NAME_TAG_PALETTE,
  NAME_TAG_STRAPS,
  type CatNameTagConfig,
} from './catNameTag';

function shade(hex: string, factor: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const v = m[1];
  const c = [0, 2, 4].map((i) =>
    Math.max(0, Math.min(255, Math.round(parseInt(v.slice(i, i + 2), 16) * factor))));
  return `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export class Scarf2D {
  // 保留配置结构以兼容上层设置链路；围巾绘制取 strap 色（回退 accent）与 name 绣字。
  private config: CatNameTagConfig = {
    enabled: false,
    collarEnabled: false,
    name: '',
    strap: 'red',
    withBell: true,
    size: 'standard',
    fontStyle: 'rounded',
    showPawIcon: false,
  };
  private swingAngle = 0;
  private swingVel = 0;
  private prevNeckX = 0;
  private hasPrevNeck = false;
  // 最近一次绘制位置（逻辑坐标），供点击命中测试使用
  private bandX = 0;
  private bandY = 0;
  private bandRx = 0;
  private bandTilt = 0;
  private hasBand = false;

  public setConfig(config: Partial<CatNameTagConfig>): void {
    this.config = { ...this.config, ...config };
  }

  public getConfig(): Readonly<CatNameTagConfig> {
    return this.config;
  }

  /** 显隐跟随围巾设置（常驻；大肥鱼由上层直接隐藏）。 */
  public isCollarActive(): boolean {
    return this.config.collarEnabled === true;
  }

  /** 围巾可点击：命中围巾带/垂角区域后由上层循环切换颜色。 */
  public hitTestLogical(x: number, y: number): boolean {
    if (!this.isCollarActive() || !this.hasBand) return false;
    const c = Math.cos(-this.bandTilt * 0.32);
    const s = Math.sin(-this.bandTilt * 0.32);
    const dx = x - this.bandX;
    const dy = y - this.bandY;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    // 围巾带（含描边余量）
    if (Math.abs(lx) <= this.bandRx * 1.15 && ly >= -12 && ly <= 23) return true;
    // 垂下的角 + 流苏
    const tx = lx - this.bandRx * 0.52;
    return tx >= -16 && tx <= 18 && ly >= 8 && ly <= 54;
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

  /** 绣字：在围巾带上画自适应宽度的名牌文字（线色使用固定鱼牌调色板）。 */
  private drawEmbroideredText(
    ctx: CanvasRenderingContext2D,
    text: string,
    cy: number,
    maxWidth: number,
  ): void {
    const display = (text || '').trim();
    if (!display) return;
    const family = getTagFontFamily(this.config.fontStyle ?? 'rounded');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fontPx = 7.5;
    ctx.font = `700 ${fontPx}px ${family}`;
    while (fontPx > 4 && ctx.measureText(display).width > maxWidth) {
      fontPx = Math.max(4, fontPx - 0.25);
      ctx.font = `700 ${fontPx}px ${family}`;
    }
    const pal = NAME_TAG_PALETTE;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.textOutlineColor;
    ctx.lineWidth = 1.6;
    ctx.strokeText(display, 0, cy, maxWidth);
    ctx.fillStyle = pal.textColor;
    ctx.fillText(display, 0, cy, maxWidth);
  }

  public drawScarf(
    ctx: CanvasRenderingContext2D,
    neckX: number,
    neckY: number,
    neckHalfW: number,
    headTilt: number,
    accentColor: string,
  ): void {
    if (!this.isCollarActive()) {
      this.hasBand = false;
      return;
    }
    // 颜色：优先围巾设置色（红/蓝/粉/绿…），未设置（none）时回退皮肤 accent
    const strapStyle = this.config.strap === 'none' ? undefined : NAME_TAG_STRAPS[this.config.strap];
    const accent =
      strapStyle && strapStyle.color
        ? strapStyle.color
        : /^#[0-9a-f]{6}$/i.test(accentColor)
          ? accentColor
          : '#F59E42';
    const pal = NAME_TAG_PALETTE;
    const dark = shade(accent, 0.62);
    const light = shade(accent, 1.18);

    ctx.save();
    ctx.translate(neckX, neckY);
    ctx.rotate(headTilt * 0.32);

    const rx = neckHalfW * 0.96;
    const dip = 9;
    this.bandX = neckX;
    this.bandY = neckY;
    this.bandRx = rx;
    this.bandTilt = headTilt;
    this.hasBand = true;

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

    // 1b) 名牌文字：绣在围巾带中央（线色使用固定鱼牌调色板）
    if (this.config.enabled && this.config.name) {
      this.drawEmbroideredText(ctx, this.config.name, dip - 1.5, rx * 1.5);
    }

    // 2) 针织罗纹：沿弧线短竖线（装饰色跟随鱼牌质感 rim 高光）
    const ribs = 15;
    for (let i = 0; i <= ribs; i++) {
      const u = i / ribs;
      const bx = (u * 2 - 1) * rx;
      const by = (1 - (u * 2 - 1) * (u * 2 - 1)) * (dip + 4);
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = pal.rimHighlight;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - 1.5, by - 5);
      ctx.lineTo(bx - 0.5, by + 5);
      ctx.stroke();
      ctx.restore();
    }

    // 2b) 圣诞红白条纹：沿围巾弧线画几道白色织纹（仅 strap === 'christmas'）
    if (this.config.strap === 'christmas') {
      const bez = (t: number, off: number): [number, number] => {
        const mt = 1 - t;
        const x = mt * mt * -rx + t * t * rx;
        const y = mt * mt * off + 2 * mt * t * (dip + 5 + off) + t * t * off;
        return [x, y];
      };
      ctx.save();
      ctx.strokeStyle = 'rgba(252, 246, 235, 0.92)';
      ctx.lineWidth = 5.2;
      ctx.lineCap = 'butt';
      for (const c of [0.1, 0.28, 0.46, 0.64, 0.82]) {
        ctx.beginPath();
        const steps = 6;
        for (let i = 0; i <= steps; i++) {
          const [px, py] = bez(c + (i / steps) * 0.06, -0.4);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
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
    // 针织斜纹（装饰色跟随鱼牌质感）
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = pal.rimHighlight;
    ctx.lineWidth = 1.4;
    for (let y = 4; y < 30; y += 7) {
      ctx.beginPath();
      ctx.moveTo(-9, y);
      ctx.lineTo(10, y + 5);
      ctx.stroke();
    }
    ctx.restore();
    // 流苏（末端色跟随鱼牌质感 rim）
    ctx.strokeStyle = pal.rimColor;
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
