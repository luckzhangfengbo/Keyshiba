import type { CatSkinConfig } from './catSkins';

/**
 * `.kurocat` v1/v2 规范的 TypeScript 移植（源自 KuroCat-Workshop 的 `spec.js`，MIT）。
 *
 * 只搬"数据规范"部分：校验、默认值解析、导出裁剪，以及和 KeyShiba `CatSkinConfig`
 * 之间的双向映射。绘制相关逻辑（球面贴图、剪影）不在本文件里。
 */

export const KUROCAT_FORMAT_MAX = 2;

export const VALID_SPACES = [
  'head',
  'skull',
  'body',
  'tail',
  'leftEar',
  'rightEar',
  'leftArm',
  'rightArm',
  'hindLeg',
] as const;

export const PART_TEXTURE_KEYS = [
  'head',
  'body',
  'leftEar',
  'rightEar',
  'leftArm',
  'rightArm',
  'hindLeg',
  'tail',
  'leftIris',
  'rightIris',
  'leftHindPaw',
  'rightHindPaw',
] as const;

export const PART_TEXTURE_MAX_DIM = 512;
export const PART_TEXTURE_MAX_BYTES = 512 * 1024;

/** 每个部位贴图在"部位坐标"里的矩形与建议像素尺寸（与 KuroCat 一致，便于互导）。 */
export const PART_TEXTURE_SPECS: Record<
  (typeof PART_TEXTURE_KEYS)[number],
  { width: number; height: number; x0: number; y0: number; x1: number; y1: number }
> = {
  head: { width: 384, height: 384, x0: -76, y0: -66, x1: 76, y1: 66 },
  body: { width: 384, height: 384, x0: -72, y0: -132, x1: 72, y1: 24 },
  leftEar: { width: 256, height: 256, x0: -75, y0: -125, x1: 75, y1: 25 },
  rightEar: { width: 256, height: 256, x0: -75, y0: -125, x1: 75, y1: 25 },
  leftArm: { width: 256, height: 256, x0: -8, y0: -14, x1: 122, y1: 14 },
  rightArm: { width: 256, height: 256, x0: -8, y0: -14, x1: 122, y1: 14 },
  hindLeg: { width: 256, height: 256, x0: -8, y0: -14, x1: 122, y1: 14 },
  tail: { width: 256, height: 256, x0: -10, y0: -10, x1: 114, y1: 10 },
  leftIris: { width: 128, height: 128, x0: -14, y0: -13, x1: 14, y1: 13 },
  rightIris: { width: 128, height: 128, x0: -14, y0: -13, x1: 14, y1: 13 },
  leftHindPaw: { width: 128, height: 128, x0: -1.1, y0: -1.1, x1: 1.1, y1: 1.1 },
  rightHindPaw: { width: 128, height: 128, x0: -1.1, y0: -1.1, x1: 1.1, y1: 1.1 },
};

export const DECO_ANCHORS = ['headTop', 'face', 'neck', 'tailTip'] as const;

export const VALID_BRUSHES = ['round', 'soft', 'airbrush', 'smudge'] as const;

export const PALETTE_KEYS = [
  'body',
  'headBody',
  'bodyShade',
  'belly',
  'legs',
  'paws',
  'pawPads',
  'hindLeg',
  'hindPaw',
  'earOuter',
  'earInner',
  'nose',
  'mouth',
  'iris',
  'irisLeft',
  'irisRight',
  'pupil',
  'pupilLeft',
  'pupilRight',
  'tail',
  'tailTip',
  'stripes',
  'whiskers',
  'crease',
  'outline',
  'points',
  'pointsMid',
] as const;

/** 工坊滑杆范围（[最小, 最大, 默认值]）。 */
export const SHAPE_RANGES: Record<string, readonly [number, number, number]> = {
  bodyWidth: [0.85, 1.35, 1.0],
  headScale: [0.9, 1.15, 1.0],
  cheekFullness: [0.85, 1.25, 1.0],
  neckWidth: [0.65, 1.4, 1.0],
  earSize: [0.8, 1.25, 1.0],
  earBaseWidth: [0.65, 1.4, 1.0],
  earPointiness: [0.5, 1.5, 1.0],
  earSpacing: [0.65, 1.35, 1.0],
  tailLength: [0.7, 1.3, 1.0],
  tailThickness: [0.7, 1.5, 1.0],
  tailRootY: [-14.0, 14.0, 0.0],
  armSpacing: [0.55, 1.6, 1.0],
  armRootY: [-18.0, 18.0, 0.0],
  armLength: [0.65, 1.45, 1.0],
  hindLegRootX: [-16.0, 16.0, 0.0],
  hindLegRootY: [-14.0, 14.0, 0.0],
  hindLegWidth: [0.7, 1.45, 1.0],
  hindLegReach: [0.75, 1.35, 1.0],
  pawStagger: [0.0, 1.0, 1.0],
};

/** 桌面端解析时真正夹取的上下限（比工坊滑杆更宽）。 */
export const SHAPE_LIMITS: Record<string, readonly [number, number]> = {
  bodyWidth: [0.85, 1.35],
  headScale: [0.9, 1.15],
  cheekFullness: [0.85, 1.25],
  neckWidth: [0.65, 1.4],
  earSize: [0.8, 1.25],
  earBaseWidth: [0.65, 1.4],
  earPointiness: [0.5, 1.5],
  earSpacing: [0.6, 1.5],
  tailLength: [0.7, 1.3],
  tailThickness: [0.7, 1.5],
  tailRootY: [-30.0, 30.0],
  armSpacing: [0.5, 1.6],
  armRootY: [-30.0, 30.0],
  armLength: [0.6, 1.5],
  hindLegRootX: [-24.0, 24.0],
  hindLegRootY: [-24.0, 24.0],
  hindLegWidth: [0.6, 1.6],
  hindLegReach: [0.65, 1.5],
  pawStagger: [0.0, 1.0],
};

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface KurocatAnchor {
  x: number;
  y: number;
  inX?: number;
  inY?: number;
  outX?: number;
  outY?: number;
}

export interface KurocatRegion {
  space: string;
  fill: string;
  anchors: KurocatAnchor[];
  alpha?: number;
  _hidden?: boolean;
  _label?: string;
}

export interface KurocatMark {
  space: string;
  kind: 'polygon' | 'stroke';
  color?: string;
  points: [number, number][];
  alpha?: number;
  width?: number;
  brush?: string;
  softness?: number;
  _hidden?: boolean;
}

export interface KurocatDecoration {
  png: string;
  anchor: (typeof DECO_ANCHORS)[number];
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
}

export interface KurocatRaw {
  formatVersion: number;
  name?: string;
  author?: string;
  minAppVersion?: string;
  palette?: Record<string, string>;
  shape?: Record<string, unknown> & { build?: string };
  headSurface?: string;
  idleLegs?: string;
  renderStyle?: string;
  typingStyle?: string;
  regions?: KurocatRegion[];
  marks?: KurocatMark[];
  decorations?: KurocatDecoration[];
  partTextures?: Record<string, string>;
  partGradients?: Record<string, { from: string; to: string; stop?: number }>;
  partTextureOptions?: Record<string, boolean>;
  preview?: string;
  [key: string]: unknown;
}

export interface KurocatResolved {
  name: string;
  author: string;
  palette: Record<string, Rgba | null>;
  shape: Record<string, number | string>;
  regions: { space: string; fill: Rgba; anchors: KurocatAnchor[] }[];
  marks: {
    space: string;
    stroke: boolean;
    width: number;
    brush: string;
    softness: number;
    color: Rgba;
    points: { x: number; y: number }[];
  }[];
  partGradients: Record<string, { from: Rgba; to: Rgba; stop: number }>;
  partTextures: Record<string, string>;
  partTextureOptions: { hideDefaultPupil: boolean; hideDefaultNose: boolean; hideDefaultMouth: boolean };
  headSurface: 'dome' | 'plane';
  idleLegsTinted: boolean;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value);
}

export function parseHexColor(value: unknown): Rgba | null {
  if (!isValidHex(value)) return null;
  const r = parseInt(value.slice(1, 3), 16) / 255;
  const g = parseInt(value.slice(3, 5), 16) / 255;
  const b = parseInt(value.slice(5, 7), 16) / 255;
  const a = value.length === 9 ? parseInt(value.slice(7, 9), 16) / 255 : 1;
  return { r, g, b, a };
}

export function luminance(c: Rgba): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function hex2(n: number): string {
  return clamp(Math.round(n * 255), 0, 255).toString(16).padStart(2, '0');
}

/** 0..1 的 RGBA → `#rrggbb`（不透明）或 `rgba(...)`（半透明）。 */
export function rgbaToCss(color: Rgba | null, alphaMul = 1): string {
  if (!color) return 'rgba(0, 0, 0, 0)';
  const a = clamp((color.a ?? 1) * alphaMul, 0, 1);
  if (a >= 0.995) return `#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`;
  return `rgba(${Math.round(clamp(color.r, 0, 1) * 255)}, ${Math.round(clamp(color.g, 0, 1) * 255)}, ${Math.round(clamp(color.b, 0, 1) * 255)}, ${a.toFixed(2)})`;
}

export function mixColor(a: Rgba, b: Rgba, t: number): Rgba {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
    a: 1,
  };
}

export function scaleColor(c: Rgba, factor: number): Rgba {
  return { r: clamp(c.r * factor, 0, 1), g: clamp(c.g * factor, 0, 1), b: clamp(c.b * factor, 0, 1), a: c.a };
}

export function stripDataUrl(value: unknown): string {
  return typeof value === 'string' ? value.replace(/^data:image\/png;base64,/, '').replace(/\s+/g, '') : '';
}

/** 读 base64 PNG 的字节数与宽高（只看签名 + IHDR，和桌面端一致）。 */
export function pngInfo(b64: unknown): { bytes: number; width: number; height: number } | null {
  const clean = stripDataUrl(b64);
  if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) return null;
  let head: string;
  try {
    head = atob(clean.slice(0, 48));
  } catch {
    return null;
  }
  const sig = '\x89PNG\r\n\x1a\n';
  if (head.length < 24 || head.slice(0, 8) !== sig || head.slice(12, 16) !== 'IHDR') return null;
  const u32 = (offset: number): number =>
    ((head.charCodeAt(offset) << 24) >>> 0) +
    (head.charCodeAt(offset + 1) << 16) +
    (head.charCodeAt(offset + 2) << 8) +
    head.charCodeAt(offset + 3);
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return {
    bytes: Math.floor(clean.length / 4) * 3 - pad,
    width: u32(16),
    height: u32(20),
  };
}

const isVersionString = (v: unknown): boolean =>
  typeof v === 'string' && v.length <= 16 && /^[0-9]+(\.[0-9]+)*$/.test(v);

export function validateKurocat(raw: unknown): { ok: boolean; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '皮肤文件最外层必须是 JSON 对象' };
  }
  const doc = raw as Record<string, unknown>;
  if (!Number.isInteger(doc.formatVersion) || (doc.formatVersion as number) < 1) {
    return { ok: false, error: 'formatVersion 必须是正整数' };
  }
  if ((doc.formatVersion as number) > KUROCAT_FORMAT_MAX) {
    return {
      ok: false,
      error: `这个皮肤使用了更新的格式（formatVersion ${doc.formatVersion}），请刷新工坊页面`,
    };
  }
  if (doc.minAppVersion !== undefined && !isVersionString(doc.minAppVersion)) {
    return { ok: false, error: 'minAppVersion 必须是形如 "1.5.3" 的版本号' };
  }
  const name = typeof doc.name === 'string' ? doc.name.trim() : '';
  if (!name) return { ok: false, error: '皮肤名称 name 不能为空' };
  if (name.length > 40) return { ok: false, error: '皮肤名称不能超过 40 字' };
  if (doc.author !== undefined && doc.author !== null && typeof doc.author !== 'string') {
    return { ok: false, error: 'author 必须是字符串' };
  }
  const palette = doc.palette as Record<string, unknown> | undefined;
  if (!palette || typeof palette !== 'object') {
    return { ok: false, error: '缺少 palette 调色板' };
  }
  if (!isValidHex(palette.body)) {
    return { ok: false, error: 'palette.body 必须是 #RRGGBB 或 #RRGGBBAA' };
  }
  for (const key of PALETTE_KEYS) {
    const value = palette[key];
    if (value !== undefined && value !== null && !isValidHex(value)) {
      return { ok: false, error: `palette.${key} 颜色格式无效 (${String(value)})` };
    }
  }
  const shape = doc.shape as Record<string, unknown> | undefined;
  if (shape) {
    if (shape.build !== undefined && shape.build !== 'standard' && shape.build !== 'sleek') {
      return { ok: false, error: 'shape.build 必须是 standard 或 sleek' };
    }
    for (const key of Object.keys(SHAPE_RANGES)) {
      if (shape[key] !== undefined && (typeof shape[key] !== 'number' || !Number.isFinite(shape[key]))) {
        return { ok: false, error: `shape.${key} 必须是数字` };
      }
    }
  }
  if (doc.idleLegs != null && doc.idleLegs !== 'legs' && doc.idleLegs !== 'chest') {
    return { ok: false, error: 'idleLegs 必须是 legs 或 chest' };
  }
  if (doc.headSurface && doc.headSurface !== 'dome' && doc.headSurface !== 'plane') {
    return { ok: false, error: 'headSurface 必须是 dome 或 plane' };
  }
  if (doc.regions !== undefined) {
    if (!Array.isArray(doc.regions)) return { ok: false, error: 'regions 必须是数组' };
    if (doc.regions.length > 64) return { ok: false, error: 'regions 最多 64 个分区' };
    for (let i = 0; i < doc.regions.length; i += 1) {
      const region = doc.regions[i] as KurocatRegion;
      if (!region || !(VALID_SPACES as readonly string[]).includes(region.space)) {
        return { ok: false, error: `regions[${i}].space 无效` };
      }
      if (!isValidHex(region.fill)) return { ok: false, error: `regions[${i}].fill 颜色无效` };
      if (!Array.isArray(region.anchors) || region.anchors.length < 2 || region.anchors.length > 128) {
        return { ok: false, error: `regions[${i}].anchors 需要 2-128 个锚点` };
      }
      for (let k = 0; k < region.anchors.length; k += 1) {
        const anchor = region.anchors[k];
        if (typeof anchor?.x !== 'number' || typeof anchor?.y !== 'number') {
          return { ok: false, error: `regions[${i}].anchors[${k}] 缺少 x/y` };
        }
      }
    }
  }
  if (doc.marks !== undefined) {
    if (!Array.isArray(doc.marks)) return { ok: false, error: 'marks 必须是数组' };
    if (doc.marks.length > 1024) return { ok: false, error: 'marks 最多 1024 条' };
    for (let i = 0; i < doc.marks.length; i += 1) {
      const mark = doc.marks[i] as KurocatMark;
      if (!mark || !(VALID_SPACES as readonly string[]).includes(mark.space)) {
        return { ok: false, error: `marks[${i}].space 无效` };
      }
      if (mark.kind !== 'polygon' && mark.kind !== 'stroke') {
        return { ok: false, error: `marks[${i}].kind 无效` };
      }
      if (mark.color && !isValidHex(mark.color)) {
        return { ok: false, error: `marks[${i}].color 无效` };
      }
      if (!mark.color && !isValidHex(palette.stripes)) {
        return { ok: false, error: `marks[${i}] 缺少 color 且无 palette.stripes` };
      }
      const minPts = mark.kind === 'stroke' ? 2 : 3;
      if (!Array.isArray(mark.points) || mark.points.length < minPts || mark.points.length > 512) {
        return { ok: false, error: `marks[${i}].points 数量无效` };
      }
    }
  }
  if (doc.decorations !== undefined) {
    if (!Array.isArray(doc.decorations)) return { ok: false, error: 'decorations 必须是数组' };
    if (doc.decorations.length > 8) return { ok: false, error: 'decorations 最多 8 个贴纸' };
    for (let i = 0; i < doc.decorations.length; i += 1) {
      const deco = doc.decorations[i] as KurocatDecoration;
      if (!deco || typeof deco !== 'object') return { ok: false, error: `decorations[${i}] 必须是对象` };
      const info = pngInfo(deco.png);
      if (!info) return { ok: false, error: `decorations[${i}].png 必须是 base64 编码的 PNG` };
      if (info.bytes > 1024 * 1024) return { ok: false, error: `decorations[${i}].png 超过 1 MB` };
      if (info.width > 1024 || info.height > 1024) {
        return { ok: false, error: `decorations[${i}].png 尺寸超过 1024×1024` };
      }
      if (!(DECO_ANCHORS as readonly string[]).includes(deco.anchor)) {
        return { ok: false, error: `decorations[${i}].anchor 必须是 headTop / face / neck / tailTip 之一` };
      }
      for (const key of ['offsetX', 'offsetY', 'scale', 'rotation'] as const) {
        const value = deco[key];
        if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
          return { ok: false, error: `decorations[${i}].${key} 必须是数字` };
        }
      }
    }
  }
  if (doc.partTextures !== undefined && doc.partTextures !== null) {
    if (typeof doc.partTextures !== 'object' || Array.isArray(doc.partTextures)) {
      return { ok: false, error: 'partTextures 必须是对象' };
    }
    const textures = doc.partTextures as Record<string, unknown>;
    for (const key of PART_TEXTURE_KEYS) {
      const value = textures[key];
      if (value === undefined || value === null || value === '') continue;
      const info = pngInfo(value);
      if (!info) return { ok: false, error: `partTextures.${key} 必须是 base64 编码的 PNG` };
      if (info.bytes > PART_TEXTURE_MAX_BYTES) return { ok: false, error: `partTextures.${key} 超过 512 KB` };
      if (info.width < 1 || info.height < 1 || info.width > PART_TEXTURE_MAX_DIM || info.height > PART_TEXTURE_MAX_DIM) {
        return { ok: false, error: `partTextures.${key} 尺寸超过 ${PART_TEXTURE_MAX_DIM}×${PART_TEXTURE_MAX_DIM}` };
      }
    }
  }
  if (doc.partTextureOptions !== undefined && doc.partTextureOptions !== null) {
    if (typeof doc.partTextureOptions !== 'object' || Array.isArray(doc.partTextureOptions)) {
      return { ok: false, error: 'partTextureOptions 必须是对象' };
    }
    const options = doc.partTextureOptions as Record<string, unknown>;
    for (const key of ['hideDefaultPupil', 'hideDefaultNose', 'hideDefaultMouth']) {
      const value = options[key];
      if (value !== undefined && typeof value !== 'boolean') {
        return { ok: false, error: `partTextureOptions.${key} 必须是布尔值` };
      }
    }
  }
  return { ok: true, error: '' };
}

/** 补齐运行时默认值（与桌面端 `SkinSpec.hpp` 对齐）。 */
export function resolveKurocat(raw: KurocatRaw): KurocatResolved {
  const palette: Record<string, Rgba | null> = {};
  for (const key of PALETTE_KEYS) {
    palette[key] = parseHexColor(raw.palette?.[key]);
  }
  if (!palette.body) palette.body = parseHexColor('#161618');
  const body = palette.body as Rgba;
  if (!palette.legs) palette.legs = { ...body };
  if (!palette.paws) palette.paws = palette.points ? { ...palette.points } : { ...(palette.legs as Rgba) };
  if (!palette.hindLeg) palette.hindLeg = { ...(palette.legs as Rgba) };
  if (!palette.hindPaw) palette.hindPaw = { ...(palette.paws as Rgba) };
  if (!palette.irisLeft && palette.iris) palette.irisLeft = { ...palette.iris };
  if (!palette.irisRight && palette.iris) palette.irisRight = { ...palette.iris };
  if (!palette.pupilLeft && palette.pupil) palette.pupilLeft = { ...palette.pupil };
  if (!palette.pupilRight && palette.pupil) palette.pupilRight = { ...palette.pupil };
  if (!palette.earOuter) palette.earOuter = palette.points ? { ...palette.points } : { ...(palette.legs as Rgba) };
  if (!palette.tail) palette.tail = { ...(palette.earOuter as Rgba) };
  if (palette.points && !palette.pointsMid) {
    palette.pointsMid = mixColor(palette.points, body, 0.5);
  }
  const darkBody = luminance(body) < 0.45;
  if (!palette.whiskers) {
    palette.whiskers = darkBody
      ? { r: 0.88, g: 0.9, b: 0.92, a: 0.68 }
      : { r: 0x8d / 255, g: 0x81 / 255, b: 0x70 / 255, a: 0.68 };
  }
  if (!palette.crease) {
    palette.crease = darkBody
      ? { r: 0.82, g: 0.92, b: 0.89, a: 0.76 }
      : { r: 0x8b / 255, g: 0x81 / 255, b: 0x71 / 255, a: 0.6 };
  }

  const shape: Record<string, number | string> = {
    build: raw.shape?.build === 'sleek' ? 'sleek' : 'standard',
  };
  for (const [key, [, , def]] of Object.entries(SHAPE_RANGES)) {
    const [lo, hi] = SHAPE_LIMITS[key];
    const value = typeof raw.shape?.[key] === 'number' ? (raw.shape[key] as number) : def;
    shape[key] = clamp(value, lo, hi);
  }

  const regions = (raw.regions ?? [])
    .filter((region) => region && !region._hidden)
    .map((region) => {
      const fill = parseHexColor(region.fill) ?? { r: 1, g: 1, b: 1, a: 1 };
      const alpha = typeof region.alpha === 'number' ? clamp(region.alpha, 0, 1) : 1;
      return {
        space: region.space,
        fill: { ...fill, a: fill.a * alpha },
        anchors: region.anchors.map((anchor) => ({
          x: clamp(anchor.x, -400, 400),
          y: clamp(anchor.y, -400, 400),
          inX: clamp(anchor.inX ?? anchor.x, -400, 400),
          inY: clamp(anchor.inY ?? anchor.y, -400, 400),
          outX: clamp(anchor.outX ?? anchor.x, -400, 400),
          outY: clamp(anchor.outY ?? anchor.y, -400, 400),
        })),
      };
    });

  const marks = (raw.marks ?? [])
    .filter((mark) => mark && !mark._hidden)
    .map((mark) => {
      const base = mark.color ? parseHexColor(mark.color) : palette.stripes;
      const color = base ? { ...base } : { r: 0.2, g: 0.2, b: 0.2, a: 1 };
      const alpha = typeof mark.alpha === 'number' ? clamp(mark.alpha, 0, 1) : 1;
      color.a *= alpha;
      const brush = (VALID_BRUSHES as readonly string[]).includes(mark.brush ?? '') ? (mark.brush as string) : 'round';
      return {
        space: mark.space,
        stroke: mark.kind === 'stroke',
        width: mark.kind === 'stroke' ? clamp(typeof mark.width === 'number' ? mark.width : 2, 0.2, 24) : 0,
        brush,
        softness: typeof mark.softness === 'number' ? clamp(mark.softness, 0, 1) : 0.65,
        color,
        points: mark.points.map(([x, y]) => ({ x: clamp(x, -400, 400), y: clamp(y, -400, 400) })),
      };
    });

  const partGradients: KurocatResolved['partGradients'] = {};
  if (raw.partGradients && typeof raw.partGradients === 'object') {
    for (const space of VALID_SPACES) {
      const gradient = raw.partGradients[space];
      if (gradient && isValidHex(gradient.from) && isValidHex(gradient.to)) {
        partGradients[space] = {
          from: parseHexColor(gradient.from) as Rgba,
          to: parseHexColor(gradient.to) as Rgba,
          stop: typeof gradient.stop === 'number' ? clamp(gradient.stop, 0.1, 0.9) : 0.5,
        };
      }
    }
  }

  const partTextures: Record<string, string> = {};
  if (raw.partTextures && typeof raw.partTextures === 'object') {
    for (const key of PART_TEXTURE_KEYS) {
      const value = raw.partTextures[key];
      if (value && pngInfo(value)) partTextures[key] = stripDataUrl(value);
    }
  }
  const options = raw.partTextureOptions ?? {};

  return {
    name: (raw.name ?? '未命名皮肤').trim().slice(0, 40),
    author: (raw.author ?? '').trim().slice(0, 40),
    palette,
    shape,
    regions,
    marks,
    partGradients,
    partTextures,
    partTextureOptions: {
      hideDefaultPupil: Boolean(options.hideDefaultPupil),
      hideDefaultNose: Boolean(options.hideDefaultNose),
      hideDefaultMouth: Boolean(options.hideDefaultMouth),
    },
    headSurface: raw.headSurface === 'plane' ? 'plane' : 'dome',
    idleLegsTinted: raw.idleLegs !== 'chest',
  };
}

/** 生成规范、精简的 `.kurocat` JSON（导出用）。 */
export function sanitizeKurocatForExport(raw: KurocatRaw, previewBase64?: string): KurocatRaw {
  const clean: KurocatRaw = {
    formatVersion: 1,
    name: ((raw.name ?? '我的小猫').trim() || '我的小猫').slice(0, 40),
  };
  const author = (raw.author ?? '').trim().slice(0, 40);
  if (author) clean.author = author;

  const palette: Record<string, string> = {};
  for (const key of PALETTE_KEYS) {
    const value = raw.palette?.[key];
    if (!isValidHex(value)) continue;
    if (key === 'nose') {
      const parsed = parseHexColor(value);
      if (parsed && parsed.a < 0.01) continue;
    }
    palette[key] = value.toUpperCase();
  }
  if (!palette.body) palette.body = '#161618';
  clean.palette = palette;

  const shape: Record<string, unknown> = {
    build: raw.shape?.build === 'sleek' ? 'sleek' : 'standard',
  };
  for (const [key, [, , def]] of Object.entries(SHAPE_RANGES)) {
    const [lo, hi] = SHAPE_LIMITS[key];
    const value = typeof raw.shape?.[key] === 'number' ? clamp(raw.shape[key] as number, lo, hi) : def;
    if (Math.abs(value - def) > 0.004) shape[key] = round2(value);
  }
  clean.shape = shape as KurocatRaw['shape'];
  clean.headSurface = raw.headSurface === 'plane' ? 'plane' : 'dome';
  if (raw.renderStyle) clean.renderStyle = raw.renderStyle;
  if (raw.typingStyle) clean.typingStyle = raw.typingStyle;
  if (raw.idleLegs === 'chest') clean.idleLegs = 'chest';

  if (raw.regions && raw.regions.length > 0) {
    clean.regions = raw.regions
      .filter((region) => region && !region._hidden && (VALID_SPACES as readonly string[]).includes(region.space))
      .slice(0, 64)
      .map((region) => {
        const out: KurocatRegion = {
          space: region.space,
          fill: isValidHex(region.fill) ? region.fill.toUpperCase() : '#FAF6EE',
          anchors: region.anchors.slice(0, 128).map((anchor) => {
            const point: KurocatAnchor = {
              x: round2(clamp(anchor.x, -400, 400)),
              y: round2(clamp(anchor.y, -400, 400)),
            };
            if (anchor.inX !== undefined && (Math.abs(anchor.inX - anchor.x) > 0.05 || Math.abs((anchor.inY ?? anchor.y) - anchor.y) > 0.05)) {
              point.inX = round2(clamp(anchor.inX, -400, 400));
              point.inY = round2(clamp(anchor.inY ?? anchor.y, -400, 400));
            }
            if (anchor.outX !== undefined && (Math.abs(anchor.outX - anchor.x) > 0.05 || Math.abs((anchor.outY ?? anchor.y) - anchor.y) > 0.05)) {
              point.outX = round2(clamp(anchor.outX, -400, 400));
              point.outY = round2(clamp(anchor.outY ?? anchor.y, -400, 400));
            }
            return point;
          }),
        };
        if (typeof region.alpha === 'number' && region.alpha < 0.999) out.alpha = round2(clamp(region.alpha, 0, 1));
        return out;
      });
  }

  if (raw.marks && raw.marks.length > 0) {
    clean.marks = raw.marks
      .filter((mark) => mark && !mark._hidden && (VALID_SPACES as readonly string[]).includes(mark.space))
      .slice(0, 1024)
      .map((mark) => {
        const out: KurocatMark = {
          space: mark.space,
          kind: mark.kind === 'stroke' ? 'stroke' : 'polygon',
          color: isValidHex(mark.color) ? mark.color.toUpperCase() : palette.stripes ?? '#3A3A3A',
          points: mark.points.slice(0, 512).map(([x, y]) => [round2(clamp(x, -400, 400)), round2(clamp(y, -400, 400))]),
        };
        if (typeof mark.alpha === 'number' && mark.alpha < 0.999) out.alpha = round2(clamp(mark.alpha, 0, 1));
        if (out.kind === 'stroke') {
          out.width = round2(clamp(typeof mark.width === 'number' ? mark.width : 2.2, 0.2, 24));
          if (mark.brush && (VALID_BRUSHES as readonly string[]).includes(mark.brush) && mark.brush !== 'round') {
            out.brush = mark.brush;
            if (typeof mark.softness === 'number') out.softness = round2(clamp(mark.softness, 0, 1));
          }
        }
        return out;
      });
  }

  if (raw.partGradients && typeof raw.partGradients === 'object') {
    const gradients: Record<string, { from: string; to: string; stop: number }> = {};
    for (const space of VALID_SPACES) {
      const gradient = raw.partGradients[space];
      if (gradient && isValidHex(gradient.from) && isValidHex(gradient.to)) {
        gradients[space] = {
          from: gradient.from.toUpperCase(),
          to: gradient.to.toUpperCase(),
          stop: round2(clamp(typeof gradient.stop === 'number' ? gradient.stop : 0.5, 0.1, 0.9)),
        };
      }
    }
    if (Object.keys(gradients).length) clean.partGradients = gradients;
  }

  if (raw.decorations && raw.decorations.length > 0) {
    const decorations = raw.decorations
      .filter((deco) => deco && (DECO_ANCHORS as readonly string[]).includes(deco.anchor) && pngInfo(deco.png))
      .slice(0, 8);
    if (decorations.length) {
      clean.decorations = decorations.map((deco) => ({
        png: stripDataUrl(deco.png),
        anchor: deco.anchor,
        offsetX: round2(clamp(typeof deco.offsetX === 'number' ? deco.offsetX : 0, -120, 120)),
        offsetY: round2(clamp(typeof deco.offsetY === 'number' ? deco.offsetY : 0, -120, 120)),
        scale: round2(clamp(typeof deco.scale === 'number' ? deco.scale : 1, 0.05, 4)),
        rotation: round2(clamp(typeof deco.rotation === 'number' ? deco.rotation : 0, -180, 180)),
      }));
    }
  }

  if (raw.partTextures && typeof raw.partTextures === 'object') {
    const textures: Record<string, string> = {};
    for (const key of PART_TEXTURE_KEYS) {
      const value = raw.partTextures[key];
      if (value && pngInfo(value)) textures[key] = stripDataUrl(value);
    }
    if (Object.keys(textures).length) clean.partTextures = textures;
  }

  if (raw.partTextureOptions && typeof raw.partTextureOptions === 'object') {
    const options: Record<string, boolean> = {};
    for (const key of ['hideDefaultPupil', 'hideDefaultNose', 'hideDefaultMouth']) {
      if (raw.partTextureOptions[key] === true) options[key] = true;
    }
    if (Object.keys(options).length) clean.partTextureOptions = options;
  }

  if (previewBase64) clean.preview = previewBase64;
  return clean;
}

/** 把 `.kurocat` 的调色板/体型折叠成 KeyShiba 的 `CatSkinConfig`。 */
export function kurocatToSkin(raw: KurocatRaw): CatSkinConfig {
  const resolved = resolveKurocat(raw);
  const pal = resolved.palette;
  const body = (pal.body as Rgba) ?? { r: 0.1, g: 0.1, b: 0.1, a: 1 };
  const css = (color: Rgba | null | undefined, fallback: Rgba): string => rgbaToCss(color ?? fallback);

  const shape = resolved.shape as Record<string, number | string>;
  const num = (key: string): number => (typeof shape[key] === 'number' ? (shape[key] as number) : 1);

  const tailThickness = num('tailThickness');
  const tailLength = num('tailLength');
  const tailShape = tailThickness > 1.28 ? 'plume' : tailLength < 0.8 ? 'stub' : 'default';

  const cheek = num('cheekFullness');
  const faceShape = cheek >= 1.12 ? 'wide' : cheek <= 0.94 ? 'oval' : 'round';
  const pointiness = num('earPointiness');
  const earBase = num('earBaseWidth');
  const earShape = pointiness <= 0.82 ? 'round' : pointiness >= 1.2 ? 'tall' : earBase >= 1.2 ? 'wide' : 'cat';

  const hasPoints = Boolean(pal.points);
  const hasStripes = resolved.marks.some((mark) => mark.stroke) || Boolean(pal.stripes);
  const hasStrokes = resolved.regions.length;
  const pattern = hasPoints
    ? 'siamese'
    : hasStripes
      ? 'tabby'
      : hasStrokes >= 2
        ? 'calico'
        : 'solid';

  const iris = pal.irisLeft ?? pal.iris ?? { r: 0.49, g: 0.71, b: 0.94, a: 1 };
  const skin: CatSkinConfig = {
    id: 'custom-draft',
    name: resolved.name || '我的小猫',
    builtin: false,
    furColor: css(pal.body, body),
    furSecondaryColor: css(pal.bodyShade, scaleColor(body, 0.88)),
    bellyBibColor: css(pal.belly, body),
    outlineColor: css(pal.outline, scaleColor(body, 0.55)),
    earOuterColor: css(pal.earOuter, body),
    earInnerColor: css(pal.earInner, mixColor(body, { r: 1, g: 0.75, b: 0.75, a: 1 }, 0.5)),
    noseColor: css(pal.nose, { r: 0.89, g: 0.64, b: 0.64, a: 1 }),
    mouthColor: css(pal.mouth, { r: 0.54, g: 0.42, b: 0.36, a: 1 }),
    blushColor: css(null, { r: 0.94, g: 0.67, b: 0.64, a: 1 }),
    whiskerColor: css(pal.whiskers, { r: 0.55, g: 0.5, b: 0.44, a: 0.85 }),
    eyeColorTop: css(pal.irisLeft ?? pal.iris, { r: 0.49, g: 0.71, b: 0.94, a: 1 }),
    eyeColorBottom: css(scaleColor(pal.irisRight ?? pal.iris ?? iris, 0.62), scaleColor(iris, 0.62)),
    pupilColor: css(pal.pupilLeft ?? pal.pupil, { r: 0.11, g: 0.11, b: 0.13, a: 1 }),
    accentColor: '#f0a45c',
    accentSideColor: '#cf7c34',
    pattern,
    faceShape,
    earShape,
    tailShape,
    eyeCatchlight: true,
    tailColor: css(pal.tail, body),
    tailTipColor: css(pal.tailTip, (pal.tail as Rgba) ?? body),
    armColor: css(pal.legs, body),
    pawColor: css(pal.paws, body),
    maskColor: css(pal.pointsMid, scaleColor(body, 0.8)),
    stripeColor: css(pal.stripes, scaleColor(body, 0.7)),
    calicoPatchColor: css(pal.earOuter, body),
    headWidth: clamp(num('headScale'), 0.78, 1.32),
    bodyChubbiness: clamp(num('bodyWidth'), 0.8, 1.25),
    earScale: clamp(num('earSize'), 0.55, 1.55),
    earSpacing: clamp(num('earSpacing'), 0.7, 1.35),
    tailLengthScale: clamp(tailLength, 0.6, 1.4),
    legLengthScale: clamp(num('hindLegReach'), 0.45, 1.2),
    tailStripes: hasStripes && !hasPoints,
    tailFluffy: tailShape === 'plume',
  };
  return skin;
}

/** 皮肤里的颜色可能是 `#rrggbb` 或 `rgba(...)`，导出前统一成 `.kurocat` 认的十六进制。 */
function toKurocatHex(value: string | undefined, fallback: string): string {
  const source = typeof value === 'string' ? value.trim() : '';
  if (isValidHex(source)) return source.toUpperCase();
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(source);
  if (rgba) {
    const parts = [rgba[1], rgba[2], rgba[3]].map((n) =>
      clamp(Math.round(Number(n)), 0, 255).toString(16).padStart(2, '0'),
    );
    const alpha = rgba[4] === undefined ? 1 : Number(rgba[4]);
    const hex = `#${parts.join('')}`.toUpperCase();
    if (alpha >= 0.995) return hex;
    const a = clamp(Math.round(alpha * 255), 0, 255).toString(16).padStart(2, '0');
    return `${hex}${a.toUpperCase()}`;
  }
  return fallback;
}

/** 把 KeyShiba 皮肤折回 `.kurocat` 调色板 + 体型（导出用）。 */
export function skinToKurocatPalette(skin: CatSkinConfig): Record<string, string> {
  const get = (key: keyof CatSkinConfig): string | undefined => {
    const value = (skin as unknown as Record<string, unknown>)[key as string];
    return typeof value === 'string' ? value : undefined;
  };
  const hex = (value: string | undefined, fallback: string): string => toKurocatHex(value, fallback);
  const colour = hex(get('furColor'), '#161618');
  return {
    body: colour,
    bodyShade: hex(get('furSecondaryColor'), colour),
    belly: hex(get('bellyBibColor'), colour),
    earOuter: hex(get('earOuterColor'), colour),
    earInner: hex(get('earInnerColor'), '#E9B7AE'),
    nose: hex(get('noseColor'), '#E2A2A2'),
    mouth: hex(get('mouthColor'), '#8A6A5C'),
    whiskers: hex(get('whiskerColor'), '#9C8B77'),
    iris: hex(get('eyeColorTop'), '#7CB6EF'),
    irisLeft: hex(get('eyeColorTop'), '#7CB6EF'),
    irisRight: hex(get('rightEyeColorTop') ?? get('eyeColorTop'), '#7CB6EF'),
    pupil: hex(get('pupilColor'), '#1B1D22'),
    pupilLeft: hex(get('pupilColor'), '#1B1D22'),
    pupilRight: hex(get('pupilColor'), '#1B1D22'),
    tail: hex(get('tailColor'), colour),
    tailTip: hex(get('tailTipColor') ?? get('tailColor'), colour),
    legs: hex(get('armColor'), colour),
    paws: hex(get('pawColor'), colour),
    stripes: hex(get('stripeColor'), '#3A3A3A'),
    outline: hex(get('outlineColor'), colour),
    ...(skin.pattern === 'siamese'
      ? { points: hex(get('maskColor') ?? get('furSecondaryColor'), '#35261F') }
      : {}),
  };
}

export function skinToKurocatShape(skin: CatSkinConfig): Record<string, number> {
  const shape: Record<string, number> = {};
  const num = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  shape.headScale = clamp(num(skin.headWidth, 1), SHAPE_LIMITS.headScale[0], SHAPE_LIMITS.headScale[1]);
  shape.bodyWidth = clamp(num(skin.bodyChubbiness, 1), SHAPE_LIMITS.bodyWidth[0], SHAPE_LIMITS.bodyWidth[1]);
  shape.earSize = clamp(num(skin.earScale, 1), SHAPE_LIMITS.earSize[0], SHAPE_LIMITS.earSize[1]);
  shape.earSpacing = clamp(num(skin.earSpacing, 1), SHAPE_LIMITS.earSpacing[0], SHAPE_LIMITS.earSpacing[1]);
  shape.tailLength = clamp(num(skin.tailLengthScale, 1), SHAPE_LIMITS.tailLength[0], SHAPE_LIMITS.tailLength[1]);
  shape.hindLegReach = clamp(num(skin.legLengthScale, 1), SHAPE_LIMITS.hindLegReach[0], SHAPE_LIMITS.hindLegReach[1]);
  if (skin.tailShape === 'plume') shape.tailThickness = 1.35;
  if (skin.tailShape === 'stub') shape.tailLength = 0.72;
  return shape;
}

/** 由当前皮肤生成一份可直接下载的 `.kurocat` 文档。 */
export function skinToKurocat(skin: CatSkinConfig, options?: { name?: string; author?: string }): KurocatRaw {
  return sanitizeKurocatForExport({
    formatVersion: 1,
    name: options?.name ?? skin.name ?? '我的小猫',
    author: options?.author ?? '',
    palette: skinToKurocatPalette(skin),
    shape: skinToKurocatShape(skin) as KurocatRaw['shape'],
    headSurface: 'dome',
  });
}
