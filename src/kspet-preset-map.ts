import type {
  CatEarShape,
  CatFaceShape,
  CatPattern,
  CatPupilShape,
  CatSkinConfig,
  CatTailShape,
} from './catSkins';

/**
 * Converts a KuroCat `.kurocat` v1/v2 skin (community workshop format) into KeyShiba's
 * parametric `CatSkinConfig`. Pure data-in / data-out so it can run in Node tests and in the
 * build script without touching the DOM.
 *
 * Fidelity is intentionally partial: palette + a few shape hints are mapped. Vector regions,
 * brush marks, embedded part textures and custom render styles have no equivalent here, so the
 * result is flagged `approx` and refined later through `presetOverrides.json`.
 */

export interface KurocatSkinFile {
  formatVersion?: number;
  name?: string;
  author?: string;
  palette?: Record<string, string>;
  shape?: Record<string, unknown>;
  regions?: unknown[];
  marks?: unknown[];
  decorations?: unknown[];
  partTextures?: Record<string, unknown>;
  renderStyle?: string;
  preview?: string;
}

export interface CommunityMetaFile {
  title?: string;
  author?: string;
  authorUrl?: string;
  description?: string;
  tags?: string[];
  createdAt?: string;
}

export interface WorkshopPreset {
  id: string;
  slug: string;
  title: string;
  author: string;
  authorUrl?: string;
  description: string;
  tags: string[];
  createdAt?: string;
  approx: boolean;
  swatches: [string, string, string, string];
  skin: CatSkinConfig;
}

export interface MapStats {
  unmappedPaletteKeys: string[];
  usedFeatures: string[];
}

const MAX_ID_LENGTH = 36;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value.trim());
}

/** `#RRGGBBAA` is valid in KuroCat but not in CatSkinConfig, which only takes `rgba()`. */
function toCssColor(value: unknown): string | undefined {
  if (!isHex(value)) return undefined;
  const hex = value.trim();
  if (hex.length === 7) return hex.toUpperCase();
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const a = Math.round((parseInt(hex.slice(7, 9), 16) / 255) * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function rgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const h = m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance(hex: string | undefined): number {
  if (!hex) return 0.5;
  const c = rgb(hex);
  if (!c) return 0.5;
  const [r, g, b] = c.map((v) => v / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function saturation(hex: string | undefined): number {
  if (!hex) return 0;
  const c = rgb(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = rgb(a);
  const cb = rgb(b);
  if (!ca || !cb) return a;
  const out = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

function lighten(hex: string, amount: number): string {
  return mixHex(hex, '#FFFFFF', amount);
}

function darken(hex: string, amount: number): string {
  return mixHex(hex, '#000000', amount);
}

function num(shape: Record<string, unknown>, key: string, fallback: number): number {
  const value = shape[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeId(slug: string): string {
  const cleaned = `kuro-${slug}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, MAX_ID_LENGTH).replace(/-+$/g, '');
}

function inferPattern(
  palette: Record<string, string>,
  marks: unknown[],
  headBody: string | undefined,
  body: string,
  belly: string | undefined,
): CatPattern {
  if (palette.points || palette.pointsMid) return 'siamese';
  if (marks.length > 6 || palette.stripes) return 'tabby';
  const bodyLum = luminance(body);
  const bellyLum = luminance(belly);
  if (bodyLum < 0.42 && bellyLum > 0.78) return 'tuxedo';
  const headLum = luminance(headBody);
  if (headBody && Math.abs(headLum - bodyLum) > 0.28) return 'siamese';
  const saturated = [body, headBody, palette.points, palette.stripes].filter(
    (c): c is string => typeof c === 'string' && saturation(c) > 0.35,
  );
  if (saturated.length >= 3) return 'calico';
  if (headBody && Math.abs(headLum - bodyLum) > 0.12) return 'bicolor';
  return 'solid';
}

function inferEarShape(shape: Record<string, unknown>): CatEarShape {
  const pointy = num(shape, 'earPointiness', 1);
  const baseWidth = num(shape, 'earBaseWidth', 1);
  const size = num(shape, 'earSize', 1);
  if (size <= 0.9) return 'small';
  if (baseWidth >= 1.2) return 'wide';
  if (pointy <= 0.75) return 'round';
  if (pointy >= 1.25) return 'tall';
  return 'cat';
}

function inferTailShape(shape: Record<string, unknown>): CatTailShape {
  const thickness = num(shape, 'tailThickness', 1);
  const length = num(shape, 'tailLength', 1);
  if (thickness >= 1.3) return 'plume';
  if (length <= 0.8) return 'stub';
  return 'default';
}

function inferPupilShape(shape: Record<string, unknown>): CatPupilShape | undefined {
  const ratio = num(shape, 'pupilRatio', 0);
  if (ratio > 0.8) return 'round';
  return undefined;
}

function inferFaceShape(shape: Record<string, unknown>, pattern: CatPattern): CatFaceShape {
  if (meshBuild(shape) === 'sleek') return 'oval';
  if (num(shape, 'cheekFullness', 1) >= 1.15) return 'wide';
  if (num(shape, 'headScale', 1) >= 1.1) return 'square';
  return pattern === 'siamese' ? 'oval' : 'round';
}

function meshBuild(shape: Record<string, unknown>): string {
  return typeof shape.build === 'string' ? shape.build : 'standard';
}

export function mapKurocatToPreset(
  slug: string,
  skin: KurocatSkinFile,
  meta: CommunityMetaFile,
): { preset: WorkshopPreset; stats: MapStats } {
  const palette: Record<string, string> = {};
  const unmapped: string[] = [];
  const known = new Set([
    'body', 'headBody', 'bodyShade', 'belly', 'legs', 'paws', 'pawPads', 'hindLeg', 'hindPaw',
    'earOuter', 'earInner', 'nose', 'mouth', 'iris', 'irisLeft', 'irisRight', 'pupil', 'pupilLeft',
    'pupilRight', 'tail', 'tailTip', 'stripes', 'whiskers', 'crease', 'outline', 'points', 'pointsMid',
    'irisInner', 'eyeLiner', 'noseDot', 'bodyShadeStart',
  ]);
  for (const [key, value] of Object.entries(skin.palette ?? {})) {
    const css = toCssColor(value);
    if (css) palette[key] = css;
    if (!known.has(key)) unmapped.push(key);
  }

  // Some hand-drawn skins keep a fully transparent `body` and paint through textures, which we
  // cannot carry over — fall back to the first opaque body-ish slot so the cat stays visible.
  const bodySlot = ['body', 'legs', 'hindLeg', 'belly', 'earOuter']
    .map((key) => palette[key])
    .find((value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value));
  const body = bodySlot ?? '#F2A452';
  const headBody = palette.headBody;
  const bellySlot = palette.belly;
  const belly =
    typeof bellySlot === 'string' && /^#[0-9a-f]{6}$/i.test(bellySlot) ? bellySlot : undefined;
  const shape = skin.shape ?? {};
  const marks = Array.isArray(skin.marks) ? skin.marks : [];
  const regions = Array.isArray(skin.regions) ? skin.regions : [];
  const decorations = Array.isArray(skin.decorations) ? skin.decorations : [];
  const hasTextures = Boolean(skin.partTextures && Object.keys(skin.partTextures).length);
  const renderStyle = skin.renderStyle;
  const pattern = inferPattern(palette, marks, headBody, body, belly);

  const eyeTop = palette.iris ?? palette.irisLeft ?? '#5A94D6';
  const eyeBottom = palette.irisInner ?? darken(eyeTop, 0.22);
  const secondary = palette.bodyShade ?? palette.legs ?? (pattern === 'siamese' ? belly ?? lighten(body, 0.18) : darken(body, 0.12));
  const mask = palette.headBody ?? palette.points ?? (pattern === 'siamese' ? darken(body, 0.55) : undefined);

  const cat: CatSkinConfig = {
    id: sanitizeId(slug),
    name: meta.title ?? skin.name ?? slug,
    builtin: false,
    furColor: pattern === 'siamese' && belly ? belly : body,
    furSecondaryColor: secondary,
    bellyBibColor: belly ?? lighten(body, 0.35),
    outlineColor: palette.outline ?? darken(body, 0.55),
    earOuterColor: palette.earOuter ?? body,
    earInnerColor: palette.earInner ?? lighten(body, 0.5),
    tailColor: palette.tail ?? body,
    tailTipColor: palette.tailTip ?? palette.tail ?? body,
    eyeColorTop: eyeTop,
    eyeColorBottom: eyeBottom,
    pupilColor: palette.pupil ?? palette.pupilLeft ?? '#12141C',
    noseColor: palette.nose ?? lighten(body, 0.55),
    mouthColor: palette.mouth ?? darken(body, 0.5),
    whiskerColor: palette.whiskers ?? 'rgba(84, 76, 70, 0.56)',
    accentColor: palette.earInner ?? body,
    accentSideColor: darken(palette.earInner ?? body, 0.2),
    pattern,
    faceShape: inferFaceShape(shape, pattern),
    headWidth: round2(clamp(1 + (num(shape, 'headScale', 1) - 1) * 2, 0.78, 1.32)),
    jawSquareness: round2(clamp((num(shape, 'cheekFullness', 1) - 1) * 1.2, 0, 0.5)),
    earShape: inferEarShape(shape),
    earScale: round2(clamp(1 + (num(shape, 'earSize', 1) - 1) * 1.6, 0.55, 1.55)),
    earSpacing: round2(clamp(num(shape, 'earSpacing', 1), 0.7, 1.35)),
    bodyChubbiness: round2(clamp(1 + (num(shape, 'bodyWidth', 1) - 1) * 0.7, 0.8, 1.25)),
    tailShape: inferTailShape(shape),
    tailLengthScale: round2(clamp(num(shape, 'tailLength', 1), 0.6, 1.4)),
    legLengthScale: round2(clamp(1 + (num(shape, 'hindLegReach', 1) - 1) * 0.8, 0.45, 1.2)),
    bodyLengthScale: round2(clamp(meshBuild(shape) === 'sleek' ? 1.12 : 1, 0.7, 1.6)),
  };

  if (pattern === 'siamese' && mask) cat.maskColor = mask;
  if (pattern === 'tabby') cat.stripeColor = palette.stripes ?? darken(body, 0.4);
  if (pattern === 'tuxedo') cat.bellyBibColor = palette.belly ?? '#FAF9F5';
  if (pattern === 'calico') cat.calicoPatchColor = palette.points ?? palette.bodyShade ?? darken(body, 0.5);
  if (pattern === 'bicolor' && headBody) {
    cat.maskColor = headBody;
    cat.foreheadBridgeColor = lighten(headBody, 0.25);
    cat.flankColor = palette.bodyShade ?? secondary;
  }
  if (palette.legs) cat.armColor = palette.legs;
  if (pattern === 'tuxedo') cat.pawColor = palette.paws ?? palette.pawPads ?? '#FAF9F5';
  else if (palette.pawPads) cat.pawColor = palette.pawPads;
  if (palette.crease) cat.legLineColor = palette.crease;
  if (palette.irisLeft && palette.irisRight && palette.irisLeft !== palette.irisRight) {
    cat.rightEyeColorTop = palette.irisRight;
  }
  const pupilShape = inferPupilShape(shape);
  if (pupilShape) cat.pupilShape = pupilShape;
  if (palette.tailTip && palette.tailTip !== palette.tail) cat.tailTipColor = palette.tailTip;
  if (pattern === 'tabby') cat.tailStripes = true;

  // Vector regions (bezier patches) and embedded textures have no parametric equivalent;
  // brush marks are re-expressed through `pattern` + `stripeColor`, so they do not force `approx`.
  const approx = Boolean(hasTextures || renderStyle || regions.length > 0);

  const swatches: [string, string, string, string] = [
    cat.furColor,
    cat.eyeColorTop,
    cat.bellyBibColor ?? cat.furColor,
    cat.accentColor ?? cat.furColor,
  ];

  const preset: WorkshopPreset = {
    id: cat.id,
    slug,
    title: meta.title ?? skin.name ?? slug,
    author: meta.author ?? skin.author ?? '社区投稿',
    authorUrl: meta.authorUrl,
    description: meta.description ?? '',
    tags: Array.isArray(meta.tags) ? meta.tags.slice(0, 6) : [],
    createdAt: meta.createdAt,
    approx,
    swatches,
    skin: cat,
  };

  const usedFeatures: string[] = [];
  if (hasTextures) usedFeatures.push('partTextures');
  if (renderStyle) usedFeatures.push(`renderStyle:${renderStyle}`);
  if (regions.length) usedFeatures.push('regions');
  if (marks.length) usedFeatures.push('marks');
  if (decorations.length) usedFeatures.push('decorations');

  return { preset, stats: { unmappedPaletteKeys: unmapped, usedFeatures } };
}
