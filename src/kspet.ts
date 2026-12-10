import type {
  CatEarShape,
  CatFaceShape,
  CatMouthShape,
  CatNoseShape,
  CatPattern,
  CatPupilShape,
  CatSkinConfig,
  CatSpot,
  CatTailShape,
} from './catSkins';
import type { AccessoryAnchor } from './accessoryCatalog';

/**
 * `.kspet` v1 — self-describing pet package.
 *
 * A single JSON file, no archive, no binary payload:
 *   { format, version, kind, name, author, license, createdAt, skin, accessories }
 *
 * `skin` is KeyShiba's own `CatSkinConfig`, so both the 2D and 3D engines can render it without
 * any translation layer. Accessories are stored as ids + transforms only; the artwork is fetched
 * from its original source at runtime and cached locally.
 */

export const KSPET_FORMAT = 'kspet';
export const KSPET_VERSION = 1;
export const KSPET_MAX_BYTES = 64 * 1024;

export type KspetKind = '2d' | '3d';

export interface PetAccessory {
  id: string;
  anchor: AccessoryAnchor;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
}

export interface KspetFile {
  format: typeof KSPET_FORMAT;
  version: number;
  kind: KspetKind;
  name: string;
  author: string;
  license: string;
  createdAt: string;
  homepage?: string;
  skin: CatSkinConfig;
  accessories: PetAccessory[];
}

export class KspetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KspetError';
  }
}

const PATTERNS: CatPattern[] = ['solid', 'bicolor', 'tuxedo', 'tabby', 'calico', 'siamese'];
const FACE_SHAPES: CatFaceShape[] = ['round', 'square', 'wide', 'fox', 'oval'];
const EAR_SHAPES: CatEarShape[] = ['cat', 'round', 'tall', 'small', 'wide', 'folded', 'floppy'];
const PUPIL_SHAPES: CatPupilShape[] = ['oval', 'round', 'slit', 'dot', 'star'];
const NOSE_SHAPES: CatNoseShape[] = ['cat', 'round', 'wide', 'small', 'none'];
const MOUTH_SHAPES: CatMouthShape[] = ['w', 'smile', 'flat', 'open', 'blep', 'none'];
const TAIL_SHAPES: CatTailShape[] = ['default', 'curl', 'plume', 'stub'];
const ANCHORS: AccessoryAnchor[] = ['headTop', 'face', 'neck', 'tailTip'];

/** Range table mirrored from `sanitize_and_validate_cat` in src-tauri/src/cats.rs, plus the
 *  fields Rust leaves unclamped (body/tail/leg/snout) so imported files can never produce
 *  degenerate geometry. */
const CLAMPS = {
  headWidth: [0.78, 1.32],
  jawSquareness: [0, 1],
  earScale: [0.55, 1.55],
  earSpacing: [0.7, 1.35],
  earTilt: [-0.45, 0.65],
  eyeSquint: [0, 0.75],
  eyeScale: [0.55, 1.45],
  eyeAspect: [0.6, 1.4],
  eyeSpacing: [0.72, 1.35],
  eyeOffsetY: [-1, 1],
  eyeTilt: [-0.5, 0.5],
  pupilScale: [0.4, 1.45],
  noseScale: [0.5, 1.8],
  noseOffsetY: [-1, 1],
  mouthScale: [0.55, 1.7],
  mouthOffsetY: [-1, 1],
  whiskerLength: [0, 1.6],
  blushScale: [0.5, 1.6],
  bodyChubbiness: [0.8, 1.25],
  bodyLengthScale: [0.7, 1.6],
  snoutLength: [0, 1],
  tailLengthScale: [0.6, 1.4],
  legLengthScale: [0.45, 1.2],
} as const satisfies Record<string, readonly [number, number]>;

type ClampKey = keyof typeof CLAMPS;

const COLOR_KEYS = [
  'furColor', 'furSecondaryColor', 'outlineColor', 'legLineColor',
  'maskColor', 'foreheadBridgeColor', 'flankColor', 'bellyBibColor', 'stripeColor', 'calicoPatchColor',
  'earOuterColor', 'earTipColor', 'earInnerColor', 'earTuftColor',
  'tailColor', 'tailTipColor',
  'eyeColorTop', 'eyeColorBottom', 'pupilColor', 'eyeRimColor', 'squintColor', 'squintGlowColor',
  'rightEyeColorTop', 'rightEyeColorBottom',
  'noseColor', 'mouthColor', 'blushColor', 'whiskerColor', 'eyebrowColor',
  'armColor', 'pawColor', 'pawOutlineColor', 'armCreaseColor',
  'accentColor', 'accentSideColor',
  'snoutColor', 'eyebrowDotColor', 'muzzleTuftColor', 'faceBlaze',
  'headwearColor', 'headwearAccentColor', 'headwearAccent2Color', 'lanyardColor',
] as const;

const BOOLEAN_KEYS = [
  'builtin', 'tailFluffy', 'tailStripes', 'eyeCatchlight', 'blushAlways',
  'eyebrowDots', 'muzzleTuft', 'faceBlaze', 'lanyard',
] as const;

function isHexColor(value: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}

function isCssColor(value: string): boolean {
  const raw = value.trim();
  if (isHexColor(raw)) return true;
  return /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/i.test(raw) && raw.length <= 48;
}

/** KuroCat palettes may carry `#RRGGBBAA`; CatSkinConfig only accepts `rgba()`. */
export function normalizeColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  const hex8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(raw);
  if (hex8) {
    const r = parseInt(hex8[1].slice(0, 2), 16);
    const g = parseInt(hex8[1].slice(2, 4), 16);
    const b = parseInt(hex8[1].slice(4, 6), 16);
    const a = Math.round((parseInt(hex8[2], 16) / 255) * 100) / 100;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (isCssColor(raw)) return raw;
  return undefined;
}

export function sanitizeCatId(raw: unknown): string {
  const source = typeof raw === 'string' ? raw : '';
  const cleaned = source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
    .replace(/-+$/g, '');
  return cleaned || 'custom-cat';
}

function clampNumber(value: unknown, key: ClampKey, fallback?: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const [lo, hi] = CLAMPS[key];
  return Math.round(Math.min(hi, Math.max(lo, value)) * 1000) / 1000;
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback?: T): T | undefined {
  if (typeof value !== 'string') return fallback;
  const norm = value.trim().toLowerCase();
  if (!norm) return fallback;
  return (allowed as readonly string[]).includes(norm) ? (norm as T) : fallback;
}

function sanitizeSpots(value: unknown): CatSpot[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const spots: CatSpot[] = [];
  for (const raw of value.slice(0, 64)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const part = pickEnum(item.part, ['head', 'body', 'leftArm', 'rightArm'] as const);
    const color = normalizeColor(item.color);
    if (!part || !color) continue;
    const num = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    spots.push({
      part,
      x: Math.round(num(item.x, 0) * 10) / 10,
      y: Math.round(num(item.y, 0) * 10) / 10,
      rx: Math.round(Math.min(90, Math.max(1.5, num(item.rx, 12))) * 10) / 10,
      ry: Math.round(Math.min(90, Math.max(1.5, num(item.ry, 12))) * 10) / 10,
      rotation: Math.round(num(item.rotation, 0) * 10) / 10,
      color,
      opacity: Math.round(Math.min(1, Math.max(0.05, num(item.opacity, 1))) * 100) / 100,
    });
  }
  return spots;
}

export function sanitizeSkin(raw: unknown): CatSkinConfig {
  if (!raw || typeof raw !== 'object') throw new KspetError('宠物文件里没有皮肤参数');
  const input = raw as Record<string, unknown>;
  const furColor = normalizeColor(input.furColor);
  if (!furColor) throw new KspetError('皮肤缺少有效的 furColor');

  const skin: CatSkinConfig = {
    id: sanitizeCatId(input.id ?? input.name),
    name: typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 40) : '我的小猫',
    furColor,
    eyeColorTop: normalizeColor(input.eyeColorTop) ?? '#F2C14E',
    builtin: false,
  };

  for (const key of COLOR_KEYS) {
    if (key === 'furColor' || key === 'eyeColorTop') continue;
    if (key === 'faceBlaze') continue;
    const value = normalizeColor(input[key]);
    if (value !== undefined) (skin as unknown as Record<string, unknown>)[key] = value;
  }
  for (const key of BOOLEAN_KEYS) {
    if (typeof input[key] === 'boolean' && key !== 'builtin') {
      (skin as unknown as Record<string, unknown>)[key] = input[key];
    }
  }
  for (const key of Object.keys(CLAMPS) as ClampKey[]) {
    const next = clampNumber(input[key], key);
    if (next !== undefined) (skin as unknown as Record<string, unknown>)[key] = next;
  }

  const pattern = pickEnum(input.pattern, PATTERNS);
  if (pattern) skin.pattern = pattern;
  const faceShape = pickEnum(input.faceShape, FACE_SHAPES);
  if (faceShape) skin.faceShape = faceShape;
  const earShape = pickEnum(input.earShape, EAR_SHAPES);
  if (earShape) skin.earShape = earShape;
  const pupilShape = pickEnum(input.pupilShape, PUPIL_SHAPES);
  if (pupilShape) skin.pupilShape = pupilShape;
  const noseShape = pickEnum(input.noseShape, NOSE_SHAPES);
  if (noseShape) skin.noseShape = noseShape;
  const mouthShape = pickEnum(input.mouthShape, MOUTH_SHAPES);
  if (mouthShape) skin.mouthShape = mouthShape;
  const tailShape = pickEnum(input.tailShape, TAIL_SHAPES);
  if (tailShape) skin.tailShape = tailShape;

  const spots = sanitizeSpots(input.spots);
  if (spots && spots.length) skin.spots = spots;

  return skin;
}

export function sanitizeAccessories(raw: unknown): PetAccessory[] {
  if (!Array.isArray(raw)) return [];
  const out: PetAccessory[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    const id = typeof value.id === 'string' ? value.id.trim().slice(0, 48) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const anchor = pickEnum(value.anchor, ANCHORS, 'headTop') as AccessoryAnchor;
    const num = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    out.push({
      id,
      anchor,
      offsetX: Math.round(Math.min(120, Math.max(-120, num(value.offsetX, 0))) * 10) / 10,
      offsetY: Math.round(Math.min(120, Math.max(-120, num(value.offsetY, 0))) * 10) / 10,
      scale: Math.round(Math.min(4, Math.max(0.05, num(value.scale, 1))) * 100) / 100,
      rotation: Math.round(Math.min(180, Math.max(-180, num(value.rotation, 0))) * 10) / 10,
    });
  }
  return out;
}

export function validateKspet(raw: unknown): KspetFile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new KspetError('不是有效的宠物文件');
  }
  const input = raw as Record<string, unknown>;
  if (input.format !== KSPET_FORMAT) throw new KspetError('这个文件不是宠物文件（kspet）');
  const version = typeof input.version === 'number' ? input.version : Number(input.version);
  if (!Number.isFinite(version) || version < 1) throw new KspetError('宠物文件版本号无效');
  if (version > KSPET_VERSION) throw new KspetError('这个宠物文件来自更新的版本，请升级程序后再试');

  const skin = sanitizeSkin(input.skin);
  const name = typeof input.name === 'string' && input.name.trim()
    ? input.name.trim().slice(0, 40)
    : skin.name;
  skin.name = name;

  return {
    format: KSPET_FORMAT,
    version: KSPET_VERSION,
    kind: input.kind === '3d' ? '3d' : '2d',
    name,
    author: typeof input.author === 'string' ? input.author.trim().slice(0, 40) : '',
    license: typeof input.license === 'string' ? input.license.trim().slice(0, 64) : '',
    createdAt: typeof input.createdAt === 'string' ? input.createdAt.slice(0, 32) : new Date().toISOString(),
    homepage: typeof input.homepage === 'string' ? input.homepage.trim().slice(0, 200) : undefined,
    skin,
    accessories: sanitizeAccessories(input.accessories),
  };
}

export function parseKspet(text: string): KspetFile {
  if (typeof text !== 'string' || !text.trim()) throw new KspetError('宠物文件是空的');
  if (text.length > KSPET_MAX_BYTES * 2) throw new KspetError('宠物文件太大了');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new KspetError('宠物文件内容损坏，无法读取');
  }
  return validateKspet(parsed);
}

export interface BuildKspetInput {
  name: string;
  author?: string;
  license?: string;
  homepage?: string;
  kind?: KspetKind;
  skin: CatSkinConfig;
  accessories?: PetAccessory[];
}

export function buildKspet(input: BuildKspetInput): KspetFile {
  const skin = sanitizeSkin(input.skin);
  const name = (input.name || '').trim().slice(0, 40) || skin.name;
  skin.name = name;
  const pet: KspetFile = {
    format: KSPET_FORMAT,
    version: KSPET_VERSION,
    kind: input.kind === '3d' ? '3d' : '2d',
    name,
    author: (input.author ?? '').trim().slice(0, 40),
    license: (input.license ?? '').trim().slice(0, 64),
    createdAt: new Date().toISOString(),
    skin,
    accessories: sanitizeAccessories(input.accessories ?? []),
  };
  if (input.homepage?.trim()) pet.homepage = input.homepage.trim().slice(0, 200);
  return pet;
}

export function serializeKspet(pet: KspetFile): string {
  const text = JSON.stringify(pet, null, 2);
  if (text.length > KSPET_MAX_BYTES) {
    throw new KspetError('宠物文件内容过多，请减少斑块或饰品数量');
  }
  return text;
}

/** Adds a numeric suffix so repeated imports never overwrite an existing cat. */
export function uniqueCatId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const id = sanitizeCatId(base);
  if (!used.has(id)) return id;
  for (let i = 2; i < 1000; i += 1) {
    const suffix = `-${i}`;
    const next = `${id.slice(0, 36 - suffix.length)}${suffix}`;
    if (!used.has(next)) return next;
  }
  return `${id.slice(0, 30)}-${Date.now().toString(36).slice(-5)}`;
}
