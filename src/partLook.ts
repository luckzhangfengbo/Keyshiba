import type { CatSkinConfig } from './catSkins.ts';
import { PART_TEXTURE_SPECS } from './kurocatSpec.ts';

/**
 * 部位外观烘焙：把「当前这只猫」的样子按部位画进部位坐标里。
 *
 * 拆件舞台和部位编辑器读的都是 PixelLayerEngine 的部位贴图，之前只铺一层纯色，
 * 所以拆开后看不出这是哪只猫。这里用皮肤配色 + 花纹 + 五官，在同一套部位坐标里
 * 还原头部 / 耳朵 / 身体 / 四肢 / 尾巴 / 眼睛 / 后爪，拆件总览和画板都直接用它当底。
 *
 * 坐标与 catEngine 的 2D 绘制对齐：头部原点在头心（眼 ±23, -1，鼻 (0, 11.4)），
 * 耳朵原点在耳根，手臂沿 +x 长，尾巴沿 +x 从根到尖。`PART_VIEWS` 描述每块贴图
 * 里真正会被画出来的那一小片范围，拆件 / 编辑器只取这片，避免贴图被放大后错位。
 */

export type PartTexKey = keyof typeof PART_TEXTURE_SPECS;

export interface PartView {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 每块部位贴图里「真正属于这块身体」的范围（部位坐标）。 */
export const PART_VIEWS: Record<PartTexKey, PartView> = {
  head: { x0: -68, y0: -64, x1: 68, y1: 50 },
  body: { x0: -72, y0: -132, x1: 72, y1: 24 },
  leftEar: { x0: -24, y0: -42, x1: 24, y1: 24 },
  rightEar: { x0: -24, y0: -42, x1: 24, y1: 24 },
  leftArm: { x0: -8, y0: -14, x1: 100, y1: 14 },
  rightArm: { x0: -8, y0: -14, x1: 100, y1: 14 },
  hindLeg: { x0: -5, y0: -10, x1: 76, y1: 10 },
  tail: { x0: -10, y0: -10, x1: 114, y1: 10 },
  leftIris: { x0: -16, y0: -15, x1: 16, y1: 15 },
  rightIris: { x0: -16, y0: -15, x1: 16, y1: 15 },
  leftHindPaw: { x0: -1.1, y0: -1.1, x1: 1.1, y1: 1.1 },
  rightHindPaw: { x0: -1.1, y0: -1.1, x1: 1.1, y1: 1.1 },
};

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function parseColor(value: unknown, fallback?: Rgba): Rgba {
  const base: Rgba = fallback ? { ...fallback } : { r: 0.86, g: 0.82, b: 0.75, a: 1 };
  if (typeof value !== 'string') return base;
  const text = value.trim();
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text);
  if (hex) {
    let body = hex[1];
    if (body.length === 3 || body.length === 4) body = body.split('').map((ch) => ch + ch).join('');
    if (body.length === 6 || body.length === 8) {
      return {
        r: parseInt(body.slice(0, 2), 16) / 255,
        g: parseInt(body.slice(2, 4), 16) / 255,
        b: parseInt(body.slice(4, 6), 16) / 255,
        a: body.length === 8 ? parseInt(body.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(text);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/).filter(Boolean);
    if (parts.length >= 3) {
      const channel = (token: string): number => {
        const n = token.endsWith('%') ? (parseFloat(token) / 100) * 255 : parseFloat(token);
        return Number.isFinite(n) ? clamp01(n / 255) : 0;
      };
      const alphaToken = parts[3];
      const alpha = alphaToken === undefined
        ? 1
        : alphaToken.endsWith('%')
          ? parseFloat(alphaToken) / 100
          : parseFloat(alphaToken);
      return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: clamp01(Number.isFinite(alpha) ? alpha : 1) };
    }
  }
  return base;
}

function css(color: Rgba, alphaMul = 1): string {
  const a = clamp01(color.a * alphaMul);
  const r = Math.round(clamp01(color.r) * 255);
  const g = Math.round(clamp01(color.g) * 255);
  const b = Math.round(clamp01(color.b) * 255);
  if (a >= 0.999) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

/** 按比例调暗 / 调亮（k < 1 变暗，k > 1 变亮）。 */
function tint(color: Rgba, k: number, alphaMul = 1): string {
  return css({ r: clamp01(color.r * k), g: clamp01(color.g * k), b: clamp01(color.b * k), a: color.a }, alphaMul);
}

function mixColor(a: Rgba, b: Rgba, t: number): Rgba {
  const u = clamp01(t);
  return { r: a.r + (b.r - a.r) * u, g: a.g + (b.g - a.g) * u, b: a.b + (b.b - a.b) * u, a: a.a + (b.a - a.a) * u };
}

interface LookColors {
  fur: Rgba;
  furSoft: Rgba;
  bib: Rgba;
  outline: Rgba;
  earOuter: Rgba;
  earInner: Rgba;
  earTip: Rgba;
  eyeTop: Rgba;
  eyeBottom: Rgba;
  pupil: Rgba;
  rim: Rgba;
  nose: Rgba;
  mouth: Rgba;
  whisker: Rgba;
  blush: Rgba;
  stripe: Rgba;
  mask: Rgba;
  calico: Rgba;
  arm: Rgba;
  paw: Rgba;
  tail: Rgba;
  tailTip: Rgba;
}

function colorsOf(skin: CatSkinConfig): LookColors {
  const fur = parseColor(skin.furColor);
  const furSoft = parseColor(skin.furSecondaryColor, { r: fur.r * 0.9, g: fur.g * 0.9, b: fur.b * 0.9, a: 1 });
  const bib = parseColor(skin.bellyBibColor, fur);
  const outline = parseColor(skin.outlineColor, { r: fur.r * 0.55, g: fur.g * 0.55, b: fur.b * 0.55, a: 1 });
  const earOuter = parseColor(skin.earOuterColor, fur);
  // 与 catSkins 的解析保持一致：重点色 / 燕尾 / 三花没单独填面罩色时用默认值
  const maskFallback = skin.pattern === 'siamese' ? '#4a382c' : skin.pattern === 'bicolor' ? '#9e8e7f' : skin.pattern === 'calico' ? '#ea9446' : null;
  return {
    fur,
    furSoft,
    bib,
    outline,
    earOuter,
    earInner: parseColor(skin.earInnerColor, mixColor(fur, { r: 1, g: 0.74, b: 0.74, a: 1 }, 0.6)),
    earTip: parseColor(skin.earTipColor, earOuter),
    eyeTop: parseColor(skin.eyeColorTop, { r: 0.49, g: 0.71, b: 0.94, a: 1 }),
    eyeBottom: parseColor(skin.eyeColorBottom, { r: 0.3, g: 0.5, b: 0.78, a: 1 }),
    pupil: parseColor(skin.pupilColor, { r: 0.09, g: 0.09, b: 0.11, a: 1 }),
    rim: parseColor(skin.eyeRimColor, { r: 0.2, g: 0.16, b: 0.15, a: 0.7 }),
    nose: parseColor(skin.noseColor, { r: 0.89, g: 0.64, b: 0.64, a: 1 }),
    mouth: parseColor(skin.mouthColor, { r: 0.54, g: 0.42, b: 0.36, a: 1 }),
    whisker: parseColor(skin.whiskerColor, { r: 0.55, g: 0.5, b: 0.44, a: 0.8 }),
    blush: parseColor(skin.blushColor, { r: 0.94, g: 0.67, b: 0.64, a: 1 }),
    stripe: parseColor(
      skin.stripeColor,
      skin.maskColor ? parseColor(skin.maskColor) : { r: fur.r * 0.68, g: fur.g * 0.68, b: fur.b * 0.68, a: 1 },
    ),
    mask: maskFallback ? parseColor(skin.maskColor, parseColor(maskFallback)) : parseColor(skin.maskColor, { r: fur.r * 0.7, g: fur.g * 0.7, b: fur.b * 0.7, a: 1 }),
    calico: parseColor(skin.calicoPatchColor, parseColor('#3c3634')),
    arm: parseColor(skin.armColor, fur),
    paw: parseColor(skin.pawColor, fur),
    tail: parseColor(skin.tailColor, earOuter),
    tailTip: parseColor(skin.tailTipColor, parseColor(skin.tailColor, earOuter)),
  };
}

function useFill(ctx: CanvasRenderingContext2D, color: string | CanvasGradient | CanvasPattern): void {
  ctx.fillStyle = color;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

/** 眼睛：眼白 + 虹膜渐变 + 瞳孔 + 高光 + 上眼睑（头部与眼睛贴图共用）。 */
function drawEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  c: LookColors,
  skin: CatSkinConfig,
  mirrorCatchlight = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  useFill(ctx, css(mixColor(c.bib, { r: 1, g: 1, b: 1, a: 1 }, 0.55)));
  ctx.beginPath();
  ctx.ellipse(0, 0, rx + 1.6, ry + 1.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const iris = ctx.createLinearGradient(0, -ry, 0, ry);
  iris.addColorStop(0, css(c.eyeTop));
  iris.addColorStop(1, css(c.eyeBottom));
  useFill(ctx, iris);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = css(c.rim, 0.75);
  ctx.lineWidth = Math.max(0.6, rx * 0.11);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx - 0.4, ry - 0.4, 0, 0, Math.PI * 2);
  ctx.stroke();

  const pupilShape = skin.pupilShape ?? 'slit';
  const scale = Math.max(0.5, Math.min(1.6, skin.pupilScale ?? 1));
  useFill(ctx, css(c.pupil));
  ctx.beginPath();
  if (pupilShape === 'round') {
    ctx.ellipse(0, 0, rx * 0.42 * scale, ry * 0.42 * scale, 0, 0, Math.PI * 2);
  } else if (pupilShape === 'dot') {
    ctx.ellipse(0, 0, rx * 0.24 * scale, ry * 0.26 * scale, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0, 0, rx * 0.3 * scale, ry * 0.68 * scale, 0, 0, Math.PI * 2);
  }
  ctx.fill();

  if (skin.eyeCatchlight !== false) {
    const dir = mirrorCatchlight ? 1 : -1;
    useFill(ctx, 'rgba(255, 255, 255, 0.92)');
    ctx.beginPath();
    ctx.ellipse(dir * rx * 0.28, -ry * 0.34, rx * 0.24, ry * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.ellipse(dir * -rx * 0.18, ry * 0.3, rx * 0.11, ry * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = css(c.outline, 0.55);
  ctx.lineWidth = Math.max(0.7, ry * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-rx * 0.98, -ry * 0.42);
  ctx.quadraticCurveTo(0, -ry * 1.12, rx * 0.98, -ry * 0.42);
  ctx.stroke();
  ctx.restore();
}

function drawWhiskers(ctx: CanvasRenderingContext2D, c: LookColors, hw: number): void {
  if (c.whisker.a < 0.05) return;
  ctx.save();
  ctx.strokeStyle = css(c.whisker, 0.9);
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  const anchor = 32 * hw;
  for (let i = 0; i < 3; i += 1) {
    const y = 15 + i * 4.6;
    const len = 13 + i * 1.4;
    const slant = 2.2 + i * 1.2;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * anchor, y);
      ctx.quadraticCurveTo(side * (anchor + len * 0.6), y + slant * 0.4, side * (anchor + len), y + slant);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHead(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView): void {
  const hw = Math.max(0.82, Math.min(1.28, skin.headWidth ?? 1));
  useFill(ctx, css(c.fur));
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);

  // 头顶 / 耳根略深，脸上半部更有体积
  const cap = ctx.createLinearGradient(0, view.y0, 0, -8);
  cap.addColorStop(0, css(c.furSoft, 0.55));
  cap.addColorStop(0.55, css(c.furSoft, 0.16));
  cap.addColorStop(1, css(c.furSoft, 0));
  useFill(ctx, cap);
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);

  // 两颊提亮
  for (const side of [-1, 1]) {
    const glow = ctx.createRadialGradient(side * 34 * hw, 16, 2, side * 34 * hw, 16, 30);
    glow.addColorStop(0, css(c.bib, 0.4));
    glow.addColorStop(1, css(c.bib, 0));
    useFill(ctx, glow);
    ctx.beginPath();
    ctx.ellipse(side * 34 * hw, 16, 30, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 双色面罩：2D 引擎会直接画，但画板烘焙的头贴图会盖住它，所以这里同步画一份。
  if (skin.pattern === 'bicolor') {
    useFill(ctx, css(c.mask));
    ctx.beginPath();
    ctx.moveTo(-74, -44);
    ctx.lineTo(74, -44);
    ctx.lineTo(70, 20);
    ctx.quadraticCurveTo(42, 18, 26, 9);
    ctx.quadraticCurveTo(17, 0, 13.5, -13);
    ctx.quadraticCurveTo(7, -21.5, 0, -22.5);
    ctx.quadraticCurveTo(-7, -21.5, -13.5, -13);
    ctx.quadraticCurveTo(-17, 0, -26, 9);
    ctx.quadraticCurveTo(-42, 18, -70, 20);
    ctx.closePath();
    ctx.fill();
    if (skin.foreheadBridgeColor) {
      useFill(ctx, css(parseColor(skin.foreheadBridgeColor)));
      ctx.beginPath();
      ctx.ellipse(0, -32, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (skin.pattern === 'siamese') {
    useFill(ctx, css(c.mask));
    ctx.beginPath();
    ctx.ellipse(0, 3, 42, 27, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (skin.pattern === 'tabby') {
    ctx.save();
    ctx.strokeStyle = css(c.stripe, 0.78);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-11, -30);
    ctx.lineTo(-8, -19);
    ctx.moveTo(0, -32);
    ctx.lineTo(0, -18);
    ctx.moveTo(11, -30);
    ctx.lineTo(8, -19);
    ctx.stroke();
    ctx.lineWidth = 2.8;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 58, 6);
      ctx.lineTo(side * 42, 9);
      ctx.moveTo(side * 56, 14);
      ctx.lineTo(side * 41, 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (skin.pattern === 'calico') {
    useFill(ctx, css(c.mask, 0.92));
    ctx.beginPath();
    ctx.ellipse(-34, -18, 34, 28, -0.25, 0, Math.PI * 2);
    ctx.fill();
    useFill(ctx, css(c.calico, 0.92));
    ctx.beginPath();
    ctx.ellipse(36, -16, 32, 26, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  if (skin.pattern === 'tuxedo') {
    useFill(ctx, css(c.bib, 0.95));
    ctx.beginPath();
    ctx.ellipse(0, 22, 26, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 口鼻区
  const muzzle = ctx.createRadialGradient(0, 18, 4, 0, 18, 30);
  muzzle.addColorStop(0, css(c.bib, 0.55));
  muzzle.addColorStop(1, css(c.bib, 0));
  useFill(ctx, muzzle);
  ctx.beginPath();
  ctx.ellipse(0, 18, 30, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // 鼻子
  ctx.save();
  ctx.translate(0, 11.4);
  useFill(ctx, css(c.nose));
  ctx.beginPath();
  ctx.moveTo(-4.1, -1.8);
  ctx.quadraticCurveTo(0, -2.9, 4.1, -1.8);
  ctx.quadraticCurveTo(3.2, 2.4, 0, 2.9);
  ctx.quadraticCurveTo(-3.2, 2.4, -4.1, -1.8);
  ctx.closePath();
  ctx.fill();
  useFill(ctx, 'rgba(255, 255, 255, 0.3)');
  ctx.beginPath();
  ctx.ellipse(-1.2, -1.1, 1.4, 0.9, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 嘴
  ctx.save();
  ctx.strokeStyle = css(c.mouth, 0.9);
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 14.6);
  ctx.lineTo(0, 16.6);
  ctx.moveTo(0, 16.6);
  ctx.quadraticCurveTo(-3, 19.6, -5.8, 16.4);
  ctx.moveTo(0, 16.6);
  ctx.quadraticCurveTo(3, 19.6, 5.8, 16.4);
  ctx.stroke();
  ctx.restore();

  // 腮红
  if (skin.blushAlways || skin.pattern === 'calico') {
    for (const side of [-1, 1]) {
      useFill(ctx, css(c.blush, 0.3));
      ctx.beginPath();
      ctx.ellipse(side * 40 * hw, 20, 8.5, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const eyeSize = Math.max(0.85, Math.min(1.2, skin.eyeScale ?? 1));
  const eyeGap = Math.max(0.8, Math.min(1.25, skin.eyeSpacing ?? 1));
  const eyeY = -1 + (skin.eyeOffsetY ?? 0) * 11;
  for (const side of [-1, 1]) {
    const top = side > 0 ? parseColor(skin.rightEyeColorTop, c.eyeTop) : c.eyeTop;
    const bottom = side > 0 ? parseColor(skin.rightEyeColorBottom, c.eyeBottom) : c.eyeBottom;
    drawEye(
      ctx,
      side * 23 * eyeGap,
      eyeY,
      14.8 * eyeSize,
      13.4 * eyeSize * Math.max(0.75, Math.min(1.25, skin.eyeAspect ?? 1)),
      { ...c, eyeTop: top, eyeBottom: bottom },
      skin,
      side > 0,
    );
  }

  drawWhiskers(ctx, c, hw);
}

function drawBody(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  useFill(ctx, css(c.fur));
  ctx.fillRect(view.x0, view.y0, width, height);

  const shoulders = ctx.createLinearGradient(0, view.y0, 0, view.y0 + height * 0.55);
  shoulders.addColorStop(0, css(c.furSoft, 0.45));
  shoulders.addColorStop(1, css(c.furSoft, 0));
  useFill(ctx, shoulders);
  ctx.fillRect(view.x0, view.y0, width, height);

  if (skin.pattern === 'tabby') {
    ctx.save();
    ctx.strokeStyle = css(c.stripe, 0.42);
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i += 1) {
      const y = -86 + i * 24;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 26, y);
        ctx.quadraticCurveTo(side * 46, y + 8, side * 66, y + 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  if (skin.pattern === 'calico') {
    const patches: [number, number, number, number, Rgba][] = [
      [-46, -76, 33, 0.92, c.mask],
      [44, -42, 29, 0.86, c.calico],
    ];
    for (const [px, py, r, alpha, tone] of patches) {
      const patch = ctx.createRadialGradient(px, py, r * 0.4, px, py, r * 1.35);
      patch.addColorStop(0, css(tone, alpha));
      patch.addColorStop(0.7, css(tone, alpha * 0.9));
      patch.addColorStop(1, css(tone, 0));
      useFill(ctx, patch);
      ctx.beginPath();
      ctx.ellipse(px, py, r, r * 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 胸腹浅色围兜
  ctx.save();
  const bibGrad = ctx.createLinearGradient(0, -120, 0, view.y1);
  bibGrad.addColorStop(0, css(c.bib, 0.35));
  bibGrad.addColorStop(0.32, css(c.bib, 0.92));
  bibGrad.addColorStop(1, css(c.bib, 0.98));
  useFill(ctx, bibGrad);
  ctx.beginPath();
  ctx.moveTo(0, -126);
  ctx.bezierCurveTo(26, -120, 34, -84, 32, -44);
  ctx.bezierCurveTo(30, -8, 36, 8, 36, 22);
  ctx.bezierCurveTo(16, 28, -16, 28, -36, 22);
  ctx.bezierCurveTo(-36, 8, -30, -8, -32, -44);
  ctx.bezierCurveTo(-34, -84, -26, -120, 0, -126);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 胸口几缕毛
  ctx.save();
  ctx.strokeStyle = css(c.bib, 0.5);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const y = -58 + i * 26;
    ctx.beginPath();
    ctx.moveTo(-17, y);
    ctx.quadraticCurveTo(0, y + 7, 17, y);
    ctx.stroke();
  }
  ctx.restore();

  // 两侧轮廓压暗，和身体边缘衔接
  for (const side of [-1, 1]) {
    const edge = ctx.createLinearGradient(side * 40, 0, side * 72, 0);
    edge.addColorStop(0, css(c.furSoft, 0));
    edge.addColorStop(1, css(c.furSoft, 0.35));
    useFill(ctx, edge);
    ctx.fillRect(side < 0 ? view.x0 : 40, view.y0, 32, height);
  }
}

function drawEar(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView, side: -1 | 1): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  ctx.save();
  if (side > 0) {
    ctx.translate(view.x1, 0);
    ctx.scale(-1, 1);
    ctx.translate(-view.x0, 0);
  }
  const base = skin.pattern === 'calico' && side < 0 ? c.mask : c.earOuter;
  const grad = ctx.createLinearGradient(0, -38, 0, 20);
  grad.addColorStop(0, css(c.earTip));
  grad.addColorStop(1, css(base));
  useFill(ctx, grad);
  ctx.fillRect(view.x0, view.y0, width, height);

  // 内耳
  const inner = ctx.createLinearGradient(0, -30, 0, 16);
  inner.addColorStop(0, css(c.earInner, 0.35));
  inner.addColorStop(0.45, css(c.earInner, 0.95));
  inner.addColorStop(1, css(c.earInner, 0.75));
  useFill(ctx, inner);
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.bezierCurveTo(6, -22, 8, -4, 9, 13);
  ctx.quadraticCurveTo(0, 17, -9, 13);
  ctx.bezierCurveTo(-8, -4, -6, -22, 0, -31);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.strokeStyle = css(c.earInner, 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(0, 10);
  ctx.stroke();
  ctx.restore();

  // 耳根阴影 + 边缘压深，贴近预览里的耳朵轮廓
  const shade = ctx.createLinearGradient(0, 6, 0, 22);
  shade.addColorStop(0, css(c.furSoft, 0));
  shade.addColorStop(1, css(c.furSoft, 0.5));
  useFill(ctx, shade);
  ctx.fillRect(view.x0, 6, width, 18);

  const rim = ctx.createRadialGradient(0, 2, 6, 0, 2, 26);
  rim.addColorStop(0.5, css(c.outline, 0));
  rim.addColorStop(1, css(c.outline, 0.24));
  useFill(ctx, rim);
  ctx.fillRect(view.x0, view.y0, width, height);
  ctx.restore();
}

function drawArm(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView, side: -1 | 1): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  const furGrad = ctx.createLinearGradient(0, view.y0, 0, view.y1);
  furGrad.addColorStop(0, css(c.arm, 0.92));
  furGrad.addColorStop(0.35, css(c.arm));
  furGrad.addColorStop(1, css(c.arm, 0.9));
  useFill(ctx, furGrad);
  ctx.fillRect(view.x0, view.y0, width, height);

  // 三花：肩膀接着身侧的色块（左橙右深），到前臂渐变回手臂色
  if (skin.pattern === 'calico') {
    const tone = side < 0 ? c.mask : c.calico;
    const shoulder = ctx.createLinearGradient(0, 0, 52, 0);
    shoulder.addColorStop(0, css(tone));
    shoulder.addColorStop(0.55, css(tone));
    shoulder.addColorStop(1, css(tone, 0));
    useFill(ctx, shoulder);
    ctx.fillRect(view.x0, view.y0, 52 - view.x0, height);
  }

  if (skin.pattern === 'tabby') {
    ctx.save();
    ctx.strokeStyle = css(c.stripe, 0.4);
    for (let i = 0; i < 3; i += 1) {
      const x = 24 + i * 22;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x, view.y0 + 1);
      ctx.lineTo(x + 2, view.y1 - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 爪套
  const pawX = 82;
  const paw = ctx.createLinearGradient(pawX, 0, view.x1, 0);
  paw.addColorStop(0, css(c.paw, 0.35));
  paw.addColorStop(0.35, css(c.paw));
  paw.addColorStop(1, css(c.paw));
  useFill(ctx, paw);
  ctx.fillRect(pawX, view.y0, view.x1 - pawX, height);

  ctx.save();
  ctx.strokeStyle = css(c.outline, 0.28);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pawX, view.y0 + 1.5);
  ctx.quadraticCurveTo(pawX + 4, 0, pawX, view.y1 - 1.5);
  ctx.moveTo(30, view.y0 + 3);
  ctx.quadraticCurveTo(33, 0, 30, view.y1 - 3);
  ctx.stroke();
  ctx.restore();
}

function drawLeg(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  const grad = ctx.createLinearGradient(view.x0, 0, view.x1, 0);
  grad.addColorStop(0, css(c.arm, 0.88));
  grad.addColorStop(0.4, css(c.arm));
  grad.addColorStop(1, css(c.arm, 0.95));
  useFill(ctx, grad);
  ctx.fillRect(view.x0, view.y0, width, height);

  // 三花：后腿根部延续身侧的橙色块
  if (skin.pattern === 'calico') {
    const hip = ctx.createLinearGradient(view.x0, 0, view.x0 + 46, 0);
    hip.addColorStop(0, css(c.mask));
    hip.addColorStop(0.45, css(c.mask, 0.72));
    hip.addColorStop(1, css(c.mask, 0));
    useFill(ctx, hip);
    ctx.fillRect(view.x0, view.y0, 46, height);
  }

  if (skin.pattern === 'tabby') {
    ctx.save();
    ctx.strokeStyle = css(c.stripe, 0.35);
    ctx.lineWidth = 4;
    for (let i = 0; i < 2; i += 1) {
      const x = 18 + i * 18;
      ctx.beginPath();
      ctx.moveTo(x, view.y0 + 1);
      ctx.lineTo(x + 1.5, view.y1 - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  const pawX = 58;
  const paw = ctx.createLinearGradient(pawX, 0, view.x1, 0);
  paw.addColorStop(0, css(c.paw, 0.3));
  paw.addColorStop(0.4, css(c.paw));
  useFill(ctx, paw);
  ctx.fillRect(pawX, view.y0, view.x1 - pawX, height);
}

function drawTail(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  useFill(ctx, css(c.tail));
  ctx.fillRect(view.x0, view.y0, width, height);

  if (skin.tailStripes) {
    const tipLum = 0.299 * c.tailTip.r + 0.587 * c.tailTip.g + 0.114 * c.tailTip.b;
    const stripeTone = skin.stripeColor
      ? c.stripe
      : mixColor(
          c.tailTip,
          tipLum > 0.5 ? { r: 0.18, g: 0.15, b: 0.13, a: 1 } : { r: 0.96, g: 0.94, b: 0.9, a: 1 },
          0.58,
        );
    ctx.save();
    ctx.strokeStyle = css(stripeTone, 0.72);
    ctx.lineWidth = 4.4;
    for (let i = 0; i < 3; i += 1) {
      const x = 26 + i * 24;
      ctx.beginPath();
      ctx.moveTo(x, view.y0 + 1);
      ctx.lineTo(x + 2, view.y1 - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 尾尖：从 92 到尖部逐渐换成尾尖色
  const tip = ctx.createLinearGradient(88, 0, view.x1, 0);
  tip.addColorStop(0, css(c.tailTip, 0));
  tip.addColorStop(0.6, css(c.tailTip, 0.85));
  tip.addColorStop(1, css(c.tailTip, 1));
  useFill(ctx, tip);
  ctx.fillRect(88, view.y0, view.x1 - 88, height);

  const mid = ctx.createLinearGradient(0, -8, 0, 8);
  mid.addColorStop(0, css(c.furSoft, 0.18));
  mid.addColorStop(0.5, css(c.furSoft, 0));
  mid.addColorStop(1, css(c.furSoft, 0.26));
  useFill(ctx, mid);
  ctx.fillRect(view.x0, view.y0, width, height);
}

function drawHindPaw(ctx: CanvasRenderingContext2D, c: LookColors, view: PartView): void {
  const width = view.x1 - view.x0;
  const height = view.y1 - view.y0;
  useFill(ctx, css(c.paw));
  ctx.fillRect(view.x0, view.y0, width, height);

  const grad = ctx.createRadialGradient(0, -0.2, 0.1, 0, 0, 1.1);
  grad.addColorStop(0, css(mixColor(c.paw, { r: 1, g: 1, b: 1, a: 1 }, 0.28), 0.5));
  grad.addColorStop(1, css(c.paw, 0));
  useFill(ctx, grad);
  ctx.fillRect(view.x0, view.y0, width, height);

  ctx.save();
  ctx.strokeStyle = css(c.outline, 0.32);
  ctx.lineWidth = 0.045;
  ctx.lineCap = 'round';
  for (const x of [-0.34, 0.34]) {
    ctx.beginPath();
    ctx.moveTo(x, -0.82);
    ctx.quadraticCurveTo(x + 0.05, -0.1, x * 0.7, 0.7);
    ctx.stroke();
  }
  useFill(ctx, css(c.blush, 0.42));
  ctx.beginPath();
  ctx.ellipse(0, 0.16, 0.4, 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawIris(ctx: CanvasRenderingContext2D, skin: CatSkinConfig, c: LookColors, view: PartView, side: -1 | 1): void {
  const top = side > 0 ? parseColor(skin.rightEyeColorTop, c.eyeTop) : c.eyeTop;
  const bottom = side > 0 ? parseColor(skin.rightEyeColorBottom, c.eyeBottom) : c.eyeBottom;
  const grad = ctx.createLinearGradient(0, view.y0, 0, view.y1);
  grad.addColorStop(0, css(top));
  grad.addColorStop(1, css(bottom));
  useFill(ctx, grad);
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);

  const outer = ctx.createRadialGradient(0, 2, 4, 0, 0, 16);
  outer.addColorStop(0, css(top, 0));
  outer.addColorStop(1, css(c.pupil, 0.28));
  useFill(ctx, outer);
  ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);

  drawEye(ctx, 0, 0, 14.6, 13.4, { ...c, eyeTop: top, eyeBottom: bottom }, skin, side > 0);
}

/** 影响「部位外观烘焙」的皮肤字段签名，用来判断要不要重烘底图。 */
const LOOK_KEYS = [
  'furColor',
  'furSecondaryColor',
  'bellyBibColor',
  'outlineColor',
  'pattern',
  'stripeColor',
  'maskColor',
  'calicoPatchColor',
  'earOuterColor',
  'earTipColor',
  'earInnerColor',
  'eyeColorTop',
  'eyeColorBottom',
  'rightEyeColorTop',
  'rightEyeColorBottom',
  'pupilColor',
  'pupilShape',
  'eyeScale',
  'eyeAspect',
  'eyeSpacing',
  'eyeOffsetY',
  'eyeCatchlight',
  'noseColor',
  'mouthColor',
  'whiskerColor',
  'blushColor',
  'blushAlways',
  'armColor',
  'pawColor',
  'tailColor',
  'tailTipColor',
  'tailStripes',
  'headWidth',
] as const;

export function lookSignature(skin: CatSkinConfig): string {
  const source = skin as unknown as Record<string, unknown>;
  return LOOK_KEYS.map((key) => String(source[key] ?? '')).join('|');
}

/** 往部位贴图上画这只猫的样子（部位坐标，非像素坐标）。 */
export function paintPartLook(
  ctx: CanvasRenderingContext2D,
  key: PartTexKey,
  width: number,
  height: number,
  skin: CatSkinConfig,
): void {
  const spec = PART_TEXTURE_SPECS[key];
  const view = PART_VIEWS[key];
  if (!spec || !view) return;
  const c = colorsOf(skin);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.scale(width / Math.max(1, spec.x1 - spec.x0), height / Math.max(1, spec.y1 - spec.y0));
  ctx.translate(-spec.x0, -spec.y0);
  ctx.beginPath();
  ctx.rect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ctx.clip();

  switch (key) {
    case 'head':
      drawHead(ctx, skin, c, view);
      break;
    case 'body':
      drawBody(ctx, skin, c, view);
      break;
    case 'leftEar':
      drawEar(ctx, skin, c, view, -1);
      break;
    case 'rightEar':
      drawEar(ctx, skin, c, view, 1);
      break;
    case 'leftArm':
      drawArm(ctx, skin, c, view, -1);
      break;
    case 'rightArm':
      drawArm(ctx, skin, c, view, 1);
      break;
    case 'hindLeg':
      drawLeg(ctx, skin, c, view);
      break;
    case 'tail':
      drawTail(ctx, skin, c, view);
      break;
    case 'leftHindPaw':
    case 'rightHindPaw':
      drawHindPaw(ctx, c, view);
      break;
    case 'leftIris':
      drawIris(ctx, skin, c, view, -1);
      break;
    case 'rightIris':
      drawIris(ctx, skin, c, view, 1);
      break;
    default:
      break;
  }
  ctx.restore();
}
