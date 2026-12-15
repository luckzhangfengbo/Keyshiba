import type { CatPattern } from '../catSkins.ts';
import type { CatPalette } from './types.ts';

/**
 * 照片调色板分析（纯函数，Node 可测）。
 *
 * 针对真实手机照片的三个坑：
 * 1. 猫往往不在整张图的正中、四周是床单/沙发 → 只统计画面中央椭圆区域内的像素，
 *    且按「中心质量」（越靠画面中心权重越高）排序，主体毛色压过背景；
 * 2. 暖光/冷光会让白毛变成橙毛/蓝毛 → 以最亮的低饱和簇为白色参考做白平衡；
 * 3. 全图平均会抹掉斑块 → 按像素聚类，角色（主色/次色/瞳色/重点色）按簇分配。
 */

export interface RgbaImage {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface PaletteSwatch {
  hex: string;
  /** 该簇占有效采样像素的比例（0-1），仅作展示。 */
  ratio: number;
  /** 中心质量：Σ(1 - 归一化离心率²)，主体判定用它而非像素数。 */
  mass: number;
  luminance: number;
  saturation: number;
  /** 白平衡校正后的 RGB 均值（0-255）。 */
  r: number;
  g: number;
  b: number;
}

export interface PaletteAnalysis {
  palette: CatPalette;
  /** 校正后的色板（含占比），供结果面板展示与人工指定主色/次色。 */
  swatches: PaletteSwatch[];
}

interface RawCluster {
  r: number;
  g: number;
  b: number;
  n: number;
  mass: number;
}

const MAX_SAMPLES = 36000;

function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function maxMin(r: number, g: number, b: number): number {
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function colorDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

interface CenterSample {
  r: number;
  g: number;
  b: number;
  /** 中心权重（1 = 画面正中心，0 = 椭圆边缘）。 */
  w: number;
}

/** 主体加权采样：画面中央椭圆内的像素（stride 抽稀到 MAX_SAMPLES 以内）。 */
export function collectCenterSamples(img: RgbaImage): CenterSample[] {
  const { data, width: w, height: h } = img;
  const channels = data.length === w * h * 3 ? 3 : 4;
  const cx = w / 2;
  const cy = h / 2;
  const rx = w * 0.42;
  const ry = h * 0.42;
  const samples: CenterSample[] = [];
  const stride = Math.max(1, Math.ceil(Math.sqrt((w * h) / MAX_SAMPLES)));
  for (let y = 0; y < h; y += stride) {
    const dy = (y - cy) / ry;
    for (let x = 0; x < w; x += stride) {
      const dx = (x - cx) / rx;
      const e = dx * dx + dy * dy;
      if (e > 1) continue;
      const i = (y * w + x) * channels;
      samples.push({ r: data[i], g: data[i + 1], b: data[i + 2], w: 1 - e });
    }
  }
  return samples;
}

/** 以最亮的低饱和簇为白色参考做白平衡，返回各通道增益（已收敛到 [0.70, 1.45]）。 */
export function whiteBalanceGains(clusters: RawCluster[], total: number): [number, number, number] {
  let best: RawCluster | null = null;
  for (const c of clusters) {
    if (c.n < total * 0.02) continue;
    const lum = luminance(c.r, c.g, c.b);
    const sat = maxMin(c.r, c.g, c.b);
    if (lum < 0.62 || sat > 0.22) continue;
    if (!best || lum > luminance(best.r, best.g, best.b)) best = c;
  }
  if (!best) return [1, 1, 1];
  const lum = 0.299 * best.r + 0.587 * best.g + 0.114 * best.b;
  const clampGain = (v: number): number => Math.max(0.7, Math.min(1.45, v));
  return [
    clampGain(lum / Math.max(1, best.r)),
    clampGain(lum / Math.max(1, best.g)),
    clampGain(lum / Math.max(1, best.b)),
  ];
}

function clusterPixels(samples: CenterSample[]): { clusters: RawCluster[]; total: number } {
  const buckets = new Map<number, RawCluster>();
  for (const s of samples) {
    const key = ((s.r >> 4) << 8) | ((s.g >> 4) << 4) | (s.b >> 4);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0, mass: 0 };
    bucket.r += s.r;
    bucket.g += s.g;
    bucket.b += s.b;
    bucket.n += 1;
    bucket.mass += s.w;
    buckets.set(key, bucket);
  }
  const clusters = Array.from(buckets.values())
    .map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, n: b.n, mass: b.mass }))
    .sort((a, b) => b.mass - a.mass);
  return { clusters, total: samples.length };
}

export function analyzePalette(img: RgbaImage): PaletteAnalysis {
  const samples = collectCenterSamples(img);
  if (!samples.length) throw new Error('图片里没有可用像素');

  const { clusters: rawClusters, total } = clusterPixels(samples);
  const [gr, gg, gb] = whiteBalanceGains(rawClusters, total);
  const corrected = rawClusters.map((c) => ({
    r: c.r * gr,
    g: c.g * gg,
    b: c.b * gb,
    n: c.n,
    mass: c.mass,
  }));

  const swatches: PaletteSwatch[] = corrected
    .slice(0, 12)
    .filter((c) => c.n >= total * 0.012)
    .map((c) => ({
      hex: toHex(c.r, c.g, c.b),
      ratio: c.n / total,
      mass: c.mass,
      luminance: luminance(c.r, c.g, c.b),
      saturation: maxMin(c.r, c.g, c.b),
      r: c.r,
      g: c.g,
      b: c.b,
    }));

  const white = swatches.find((s) => s.luminance > 0.78 && s.saturation < 0.14) ?? null;
  const colored = swatches.filter((s) => s !== white);

  // 主毛色：中心质量最高的彩色簇；若白簇的中心质量压过所有彩色簇（全白猫），白就是毛色
  const fur =
    white && colored[0] && colored[0].mass <= white.mass
      ? white
      : (colored[0] ?? white ?? swatches[0] ?? null);
  const secondary =
    colored.find((s) => s !== fur && colorDistance(s, fur!) > 60 && s.ratio > 0.05) ?? null;
  const eye =
    colored.find(
      (s) => s !== fur && s.saturation > 0.4 && s.ratio > 0.015 && colorDistance(s, fur!) > 80,
    ) ?? null;
  const point =
    colored.filter((s) => s !== fur).sort((a, b) => a.luminance - b.luminance).find((s) => s.luminance < 0.38) ??
    null;

  const whiteRatio = white ? white.ratio : 0;
  const darkRatio = colored.filter((s) => s.luminance < 0.4).reduce((acc, s) => acc + s.ratio, 0);
  const distinctStrong = colored.filter((s) => s.ratio > 0.12).length;
  const warmOrange = colored.some((s) => s.r > s.b + 40 && s.r > 150 && s.ratio > 0.1);

  let heuristicPattern: CatPattern = 'solid';
  if (whiteRatio > 0.42 && fur && fur.luminance < 0.45) heuristicPattern = 'tuxedo';
  else if (whiteRatio > 0.12 && distinctStrong >= 2 && warmOrange && darkRatio > 0.12) heuristicPattern = 'calico';
  else if (whiteRatio > 0.12) heuristicPattern = 'bicolor';
  else if (distinctStrong >= 2 && secondary) heuristicPattern = 'bicolor';

  const palette: CatPalette = {
    fur: fur ? fur.hex : '#8d7b6c',
    secondary: secondary ? secondary.hex : null,
    white: white ? white.hex : null,
    whiteRatio,
    eye: eye ? eye.hex : null,
    point: point ? point.hex : null,
    swatches: swatches.slice(0, 5).map((s) => s.hex),
    heuristicPattern,
  };
  return { palette, swatches };
}
