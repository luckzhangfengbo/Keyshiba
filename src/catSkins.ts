export interface CatSpot {
  part: 'head' | 'body' | 'leftArm' | 'rightArm';
  x: number;
  y: number;
  rx: number;
  ry: number;
  rotation?: number;
  color: string;
  opacity?: number;
}

export type CatPattern = 'solid' | 'bicolor' | 'tuxedo' | 'tabby' | 'calico' | 'siamese';
export type CatFaceShape = 'round' | 'square' | 'wide' | 'fox' | 'oval';
export type CatEarShape = 'cat' | 'round' | 'tall' | 'small' | 'wide' | 'folded' | 'floppy';
export type CatPupilShape = 'oval' | 'round' | 'slit' | 'dot' | 'star';
export type CatNoseShape = 'cat' | 'round' | 'wide' | 'small' | 'none';
export type CatMouthShape = 'w' | 'smile' | 'flat' | 'open' | 'blep' | 'none';
export type CatEyebrowStyle = 'none' | 'soft' | 'thick' | 'angry' | 'worried';
export type CatTailShape = 'default' | 'curl' | 'plume' | 'stub';
export type CatHeadwear = 'hoodie' | 'toy-hat' | 'heart-glasses';

export interface CatContourResolved {
  faceShape: CatFaceShape;
  headWidth: number;
  jawSquareness: number;
  earShape: CatEarShape;
  earScale: number;
  earSpacing: number;
  earTilt: number;
  eyeSquint: number;
  eyeScale: number;
  eyeAspect: number;
  eyeSpacing: number;
  eyeOffsetY: number;
  eyeTilt: number;
  pupilShape: CatPupilShape;
  pupilScale: number;
  noseShape: CatNoseShape;
  noseScale: number;
  noseOffsetY: number;
  mouthShape: CatMouthShape;
  mouthScale: number;
  mouthOffsetY: number;
  whiskerLength: number;
  eyebrowStyle: CatEyebrowStyle;
  blushAlways: boolean;
  blushScale: number;
  bodyChubbiness: number;

  // Breed-specific sculpting (dogs & long-snouted breeds; defaults keep cats unchanged)
  morphology: 'cat' | 'dog';
  bodyLengthScale: number;
  snoutLength: number;
  tailShape: CatTailShape;
  tailLengthScale: number;
  legLengthScale: number;
  eyebrowDots: boolean;
  muzzleTuft: boolean;
  faceBlaze: boolean;
}

export interface CatSkinConfig {
  id: string;
  name: string;
  emoji?: string;
  builtin?: boolean;

  furColor: string;
  furSecondaryColor?: string;
  outlineColor?: string;
  legLineColor?: string;

  pattern?: CatPattern;
  maskColor?: string;
  foreheadBridgeColor?: string;
  flankColor?: string;
  bellyBibColor?: string;
  stripeColor?: string;
  calicoPatchColor?: string;

  earOuterColor?: string;
  earTipColor?: string;
  earInnerColor?: string;
  earTuftColor?: string;

  tailColor?: string;
  tailTipColor?: string;
  tailFluffy?: boolean;
  tailStripes?: boolean;

  eyeColorTop: string;
  eyeColorBottom?: string;
  pupilColor?: string;
  eyeCatchlight?: boolean;
  eyeRimColor?: string;
  squintColor?: string;
  squintGlowColor?: string;
  noseColor?: string;
  mouthColor?: string;
  blushColor?: string;
  whiskerColor?: string;

  armColor?: string;
  pawColor?: string;
  pawOutlineColor?: string;
  armCreaseColor?: string;

  accentColor?: string;
  accentSideColor?: string;

  // Optional contour & full facial sculpting overrides (v1.0+)
  faceShape?: CatFaceShape;
  headWidth?: number;
  jawSquareness?: number;
  earShape?: CatEarShape;
  earScale?: number;
  earSpacing?: number;
  earTilt?: number;
  eyeSquint?: number;
  eyeScale?: number;
  eyeAspect?: number;
  eyeSpacing?: number;
  eyeOffsetY?: number;
  eyeTilt?: number;
  pupilShape?: CatPupilShape;
  pupilScale?: number;
  rightEyeColorTop?: string;
  rightEyeColorBottom?: string;
  noseShape?: CatNoseShape;
  noseScale?: number;
  noseOffsetY?: number;
  mouthShape?: CatMouthShape;
  mouthScale?: number;
  mouthOffsetY?: number;
  whiskerLength?: number;
  eyebrowStyle?: CatEyebrowStyle;
  eyebrowColor?: string;
  blushAlways?: boolean;
  blushScale?: number;
  bodyChubbiness?: number;

  // Breed-specific sculpting (optional; omitted -> cat defaults)
  morphology?: 'cat' | 'dog';
  bodyLengthScale?: number;
  snoutLength?: number;
  snoutColor?: string;
  tailShape?: CatTailShape;
  tailLengthScale?: number;
  legLengthScale?: number;
  eyebrowDots?: boolean;
  eyebrowDotColor?: string;
  muzzleTuft?: boolean;
  muzzleTuftColor?: string;
  /** Cream forehead stripe (corgi / husky style marking). */
  faceBlaze?: boolean;

  // Optional plush-charm accessories (drawn by catEngine 2D & catEngine3d 3D; omitted -> none)
  /** Head accessory: hoodie hood / toy top hat / heart sunglasses. */
  headwear?: CatHeadwear;
  /** Hood or hat main color. */
  headwearColor?: string;
  /** Primary accent: unicorn horn, frog-eye whites, hat band, glasses frame. */
  headwearAccentColor?: string;
  /** Secondary accent: carrot / hood patch / TOY label / tie stripes. */
  headwearAccent2Color?: string;
  /** Always-on plush-charm lanyard hanging behind the head with a metal clasp. */
  lanyard?: boolean;
  /** Lanyard strap color. */
  lanyardColor?: string;

  spots?: CatSpot[];
}

export interface ResolvedSkin {
  id: string;
  name: string;
  isDarkBase: boolean;
  furColor: string;
  furSecondaryColor: string;
  outlineColor: string | null;
  legLineColor: string;
  pattern: CatPattern;
  maskColor: string | null;
  foreheadBridgeColor: string | null;
  flankColor: string | null;
  bellyBibColor: string | null;
  stripeColor: string | null;
  calicoPatchColor: string | null;
  earOuterColor: string;
  earTipColor: string | null;
  earInnerColor: string | null;
  earTuftColor: string | null;
  tailColor: string;
  tailTipColor: string;
  tailFluffy: boolean;
  tailStripes: boolean;
  eyeColorTop: string;
  eyeColorBottom: string;
  rightEyeColorTop: string;
  rightEyeColorBottom: string;
  pupilColor: string;
  eyeCatchlight: boolean;
  eyeRimColor: string | null;
  squintColor: string;
  squintGlowColor: string | null;
  noseColor: string | null;
  mouthColor: string | null;
  blushColor: string | null;
  whiskerColor: string;
  eyebrowColor: string;
  snoutColor: string | null;
  eyebrowDotColor: string | null;
  muzzleTuftColor: string | null;
  armColor: string;
  pawColor: string;
  pawOutlineColor: string | null;
  armCreaseColor: string | null;
  accentColor: string;
  accentSideColor: string;
  headwear: CatHeadwear | null;
  headwearColor: string | null;
  headwearAccentColor: string | null;
  headwearAccent2Color: string | null;
  lanyard: boolean;
  lanyardColor: string;
  contour: CatContourResolved;
  spots: CatSpot[];
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function resolveCatContour(raw?: Partial<CatSkinConfig> | null): CatContourResolved {
  const fsRaw = (raw?.faceShape || 'round').toLowerCase();
  const faceShape: CatFaceShape =
    fsRaw === 'square' || fsRaw === 'wide' || fsRaw === 'fox' || fsRaw === 'oval'
      ? fsRaw
      : 'round';

  const esRaw = (raw?.earShape || 'cat').toLowerCase();
  const earShape: CatEarShape =
    esRaw === 'round' ||
    esRaw === 'tall' ||
    esRaw === 'small' ||
    esRaw === 'wide' ||
    esRaw === 'folded' ||
    esRaw === 'floppy'
      ? esRaw
      : 'cat';

  const psRaw = (raw?.pupilShape || 'oval').toLowerCase();
  const pupilShape: CatPupilShape =
    psRaw === 'round' || psRaw === 'slit' || psRaw === 'dot' || psRaw === 'star'
      ? psRaw
      : 'oval';

  const nsRaw = (raw?.noseShape || 'cat').toLowerCase();
  const noseShape: CatNoseShape =
    nsRaw === 'round' || nsRaw === 'wide' || nsRaw === 'small' || nsRaw === 'none'
      ? nsRaw
      : 'cat';

  const msRaw = (raw?.mouthShape || 'w').toLowerCase();
  const mouthShape: CatMouthShape =
    msRaw === 'smile' || msRaw === 'flat' || msRaw === 'open' || msRaw === 'blep' || msRaw === 'none'
      ? msRaw
      : 'w';

  const ebRaw = (raw?.eyebrowStyle || 'none').toLowerCase();
  const eyebrowStyle: CatEyebrowStyle =
    ebRaw === 'soft' || ebRaw === 'thick' || ebRaw === 'angry' || ebRaw === 'worried'
      ? ebRaw
      : 'none';

  const tsRaw = (raw?.tailShape || 'default').toLowerCase();
  const tailShape: CatTailShape =
    tsRaw === 'curl' || tsRaw === 'plume' || tsRaw === 'stub'
      ? (tsRaw as CatTailShape)
      : 'default';

  const numOr = (val: number | undefined, lo: number, hi: number, fallback: number): number =>
    typeof val === 'number' && Number.isFinite(val) ? clampNum(val, lo, hi) : fallback;

  const defaultHeadWidth =
    faceShape === 'square'
      ? 1.14
      : faceShape === 'wide'
        ? 1.12
        : faceShape === 'fox'
          ? 0.98
          : faceShape === 'oval'
            ? 0.93
            : 1.0;

  const defaultJawSquareness =
    faceShape === 'square' ? 0.88 : faceShape === 'wide' ? 0.36 : 0.0;

  return {
    faceShape,
    headWidth: numOr(raw?.headWidth, 0.78, 1.32, defaultHeadWidth),
    jawSquareness: numOr(raw?.jawSquareness, 0.0, 1.0, defaultJawSquareness),
    earShape,
    earScale: numOr(raw?.earScale, 0.55, 1.55, 1.0),
    earSpacing: numOr(raw?.earSpacing, 0.70, 1.35, 1.0),
    earTilt: numOr(raw?.earTilt, -0.45, 0.65, 0.0),
    eyeSquint: numOr(raw?.eyeSquint, 0.0, 0.75, 0.0),
    eyeScale: numOr(raw?.eyeScale, 0.55, 1.45, 1.0),
    eyeAspect: numOr(raw?.eyeAspect, 0.60, 1.40, 1.0),
    eyeSpacing: numOr(raw?.eyeSpacing, 0.72, 1.35, 1.0),
    eyeOffsetY: numOr(raw?.eyeOffsetY, -1.0, 1.0, 0.0),
    eyeTilt: numOr(raw?.eyeTilt, -0.50, 0.50, 0.0),
    pupilShape,
    pupilScale: numOr(raw?.pupilScale, 0.40, 1.45, 1.0),
    noseShape,
    noseScale: numOr(raw?.noseScale, 0.50, 1.80, 1.0),
    noseOffsetY: numOr(raw?.noseOffsetY, -1.0, 1.0, 0.0),
    mouthShape,
    mouthScale: numOr(raw?.mouthScale, 0.55, 1.70, 1.0),
    mouthOffsetY: numOr(raw?.mouthOffsetY, -1.0, 1.0, 0.0),
    whiskerLength: numOr(raw?.whiskerLength, 0.0, 1.60, 1.0),
    eyebrowStyle,
    blushAlways: Boolean(raw?.blushAlways),
    blushScale: numOr(raw?.blushScale, 0.50, 1.60, 1.0),
    bodyChubbiness: numOr(raw?.bodyChubbiness, 0.80, 1.25, 1.0),

    morphology: raw?.morphology === 'dog' ? 'dog' : 'cat',
    bodyLengthScale: numOr(raw?.bodyLengthScale, 0.70, 1.60, 1.0),
    snoutLength: numOr(raw?.snoutLength, 0.0, 1.0, 0.0),
    tailShape,
    tailLengthScale: numOr(raw?.tailLengthScale, 0.60, 1.40, 1.0),
    legLengthScale: numOr(raw?.legLengthScale, 0.45, 1.20, 1.0),
    eyebrowDots: Boolean(raw?.eyebrowDots),
    muzzleTuft: Boolean(raw?.muzzleTuft),
    faceBlaze: Boolean(raw?.faceBlaze),
  };
}

function parseHexLuminance(hex: string): number {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return 0.5;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function isLightColor(hex: string): boolean {
  return parseHexLuminance(hex) > 0.48;
}

export function resolveCustomSkin(raw: CatSkinConfig): ResolvedSkin {
  const fur = raw.furColor || '#f2a452';
  const darkBase = !isLightColor(fur);
  const pattern: CatPattern = raw.pattern || 'solid';
  const defaultOutline = darkBase ? null : '#524840';
  const outlineColor = raw.outlineColor !== undefined ? (raw.outlineColor || null) : defaultOutline;
  const pawColor = raw.pawColor || (pattern === 'tuxedo' ? '#faf9f5' : fur);
  const armColor = raw.armColor || fur;
  const pawIsLight = isLightColor(pawColor);

  return {
    id: raw.id,
    name: raw.name || raw.id,
    isDarkBase: darkBase,
    furColor: fur,
    furSecondaryColor: raw.furSecondaryColor || fur,
    outlineColor,
    legLineColor:
      raw.legLineColor || (darkBase ? 'rgba(214, 218, 224, 0.62)' : 'rgba(82, 72, 64, 0.62)'),
    pattern,
    maskColor: raw.maskColor || (pattern === 'siamese' ? '#4a382c' : pattern === 'bicolor' ? '#9e8e7f' : null),
    foreheadBridgeColor: raw.foreheadBridgeColor || null,
    flankColor: raw.flankColor || null,
    bellyBibColor:
      raw.bellyBibColor || (pattern === 'tuxedo' ? '#faf9f5' : null),
    stripeColor:
      raw.stripeColor || (pattern === 'tabby' ? '#9e5318' : null),
    calicoPatchColor:
      raw.calicoPatchColor || (pattern === 'calico' ? '#3a3533' : null),
    earOuterColor: raw.earOuterColor || raw.maskColor || fur,
    earTipColor: raw.earTipColor || null,
    earInnerColor: raw.earInnerColor || (darkBase ? null : '#efc4c8'),
    earTuftColor: raw.earTuftColor || null,
    tailColor: raw.tailColor || raw.earOuterColor || raw.maskColor || fur,
    tailTipColor: raw.tailTipColor || raw.earTipColor || raw.tailColor || fur,
    tailFluffy: Boolean(raw.tailFluffy),
    tailStripes: Boolean(raw.tailStripes || pattern === 'tabby'),
    eyeColorTop: raw.eyeColorTop || '#5a94d6',
    eyeColorBottom: raw.eyeColorBottom || raw.eyeColorTop || '#a3d2f2',
    rightEyeColorTop: raw.rightEyeColorTop || raw.eyeColorTop || '#5a94d6',
    rightEyeColorBottom:
      raw.rightEyeColorBottom ||
      raw.rightEyeColorTop ||
      raw.eyeColorBottom ||
      raw.eyeColorTop ||
      '#a3d2f2',
    pupilColor: raw.pupilColor || '#10141e',
    eyeCatchlight: raw.eyeCatchlight ?? !darkBase,
    eyeRimColor: raw.eyeRimColor || (darkBase ? null : 'rgba(42, 46, 58, 0.78)'),
    squintColor: raw.squintColor || (darkBase ? raw.eyeColorTop || '#F2C14E' : '#2c2928'),
    squintGlowColor: raw.squintGlowColor || null,
    noseColor: raw.noseColor !== undefined ? (raw.noseColor || null) : (darkBase ? null : '#ee8e9e'),
    mouthColor: raw.mouthColor || (darkBase ? null : 'rgba(72, 68, 76, 0.78)'),
    blushColor: raw.blushColor || (darkBase ? null : '#f492a6'),
    whiskerColor:
      raw.whiskerColor || (darkBase ? 'rgba(210, 214, 220, 0.56)' : 'rgba(84, 76, 70, 0.56)'),
    eyebrowColor: raw.eyebrowColor || (darkBase ? '#e8e2d4' : outlineColor || '#4a3d35'),
    snoutColor: raw.snoutColor || null,
    eyebrowDotColor:
      raw.eyebrowDotColor || (raw.eyebrowDots ? raw.bellyBibColor || '#f2e3c4' : null),
    muzzleTuftColor:
      raw.muzzleTuftColor || (raw.muzzleTuft ? raw.bellyBibColor || '#faf9f5' : null),
    armColor,
    pawColor,
    pawOutlineColor:
      raw.pawOutlineColor !== undefined
        ? (raw.pawOutlineColor || null)
        : (pawIsLight ? outlineColor || '#524840' : null),
    armCreaseColor:
      raw.armCreaseColor !== undefined
        ? (raw.armCreaseColor || null)
        : (!pawIsLight ? 'rgba(216, 218, 222, 0.62)' : null),
    accentColor: raw.accentColor || '#F59E42',
    accentSideColor: raw.accentSideColor || '#D97A2B',
    headwear:
      raw.headwear === 'hoodie' || raw.headwear === 'toy-hat' || raw.headwear === 'heart-glasses'
        ? raw.headwear
        : null,
    headwearColor: raw.headwearColor || null,
    headwearAccentColor: raw.headwearAccentColor || null,
    headwearAccent2Color: raw.headwearAccent2Color || null,
    lanyard: Boolean(raw.lanyard),
    lanyardColor: raw.lanyardColor || '#4a5568',
    contour: resolveCatContour(raw),
    spots: Array.isArray(raw.spots) ? raw.spots : [],
  };
}

/**
 * 毛绒挂饰系列（小黑猫挂饰 1:1 还原）：黑毛绒 + 黄圈大眼 + 粉腮红 + 圆耳短尾 + 常显挂绳/登山扣。
 * 基底参数共享，仅头饰与配色不同；桌面（DEFAULT_BUILTIN_CATS）与安卓（BUILTIN_WEB_CATS）共用。
 */
const PLUSH_CHARM_BASE: Omit<CatSkinConfig, 'id' | 'name'> = {
  emoji: '🧷',
  builtin: true,
  furColor: '#1b191d',
  furSecondaryColor: '#242227',
  outlineColor: '#0e0d10',
  legLineColor: 'rgba(228, 230, 236, 0.5)',
  pattern: 'solid',
  earOuterColor: '#1b191d',
  earInnerColor: '#e8a0b0',
  tailColor: '#1b191d',
  tailFluffy: false,
  tailStripes: false,
  eyeColorTop: '#f5c542',
  eyeColorBottom: '#f5c542',
  pupilColor: '#141116',
  eyeCatchlight: true,
  squintColor: '#f5c542',
  noseColor: '#2a272c',
  mouthColor: 'rgba(224, 226, 232, 0.75)',
  blushColor: '#f298a8',
  blushAlways: true,
  blushScale: 1.15,
  whiskerColor: 'rgba(0, 0, 0, 0)',
  whiskerLength: 0,
  armColor: '#1b191d',
  pawColor: '#2e2c31',
  pawOutlineColor: '#0e0d10',
  armCreaseColor: 'rgba(226, 228, 234, 0.4)',
  accentColor: '#f5c542',
  accentSideColor: '#d19a1e',
  faceShape: 'round',
  headWidth: 1.16,
  earShape: 'round',
  earScale: 0.82,
  earSpacing: 1.08,
  eyeScale: 1.35,
  pupilShape: 'round',
  pupilScale: 1.35,
  bodyChubbiness: 1.2,
  tailShape: 'stub',
  tailLengthScale: 0.42,
  lanyard: true,
  lanyardColor: '#4a5568',
};

export const PLUSH_CHARM_CATS: CatSkinConfig[] = [
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat',
    name: '挂饰·小黑',
  },
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat-unicorn',
    name: '挂饰·独角兽',
    emoji: '🦄',
    headwear: 'hoodie',
    headwearColor: '#a7c7e7',
    headwearAccentColor: '#f7d774',
    headwearAccent2Color: '#f59e42',
    lanyardColor: '#7fa8d9',
  },
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat-pink',
    name: '挂饰·粉帽',
    emoji: '🌸',
    headwear: 'hoodie',
    headwearColor: '#f3b8c9',
    headwearAccentColor: '#f7d774',
    headwearAccent2Color: '#ee8fb0',
    lanyardColor: '#7fa8d9',
  },
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat-frog',
    name: '挂饰·青蛙',
    emoji: '🐸',
    headwear: 'hoodie',
    headwearColor: '#8fbf6a',
    headwearAccentColor: '#f5f2ea',
    headwearAccent2Color: '#3a3632',
    lanyardColor: '#7fae55',
  },
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat-toy',
    name: '挂饰·礼帽',
    emoji: '🎩',
    headwear: 'toy-hat',
    headwearColor: '#8a5a3a',
    headwearAccentColor: '#2c2f36',
    headwearAccent2Color: '#f5f2ea',
    lanyardColor: '#2c2f36',
  },
  {
    ...PLUSH_CHARM_BASE,
    id: 'plush-cat-heart',
    name: '挂饰·墨镜',
    emoji: '💗',
    headwear: 'heart-glasses',
    headwearColor: '#d64550',
    headwearAccentColor: '#2c2f36',
    lanyardColor: '#2c2f36',
  },
];

export const DEFAULT_BUILTIN_CATS: CatSkinConfig[] = [
  {
    id: 'black',
    name: '小黑',
    emoji: '🐈‍⬛',
    builtin: true,
    furColor: '#141314',
    eyeColorTop: '#F2C14E',
    accentColor: '#F59E42',
    accentSideColor: '#D97A2B',
  },
  {
    id: 'ragdoll',
    name: '布偶猫',
    emoji: '🐱',
    builtin: true,
    furColor: '#fbf9f3',
    eyeColorTop: '#2c5594',
    accentColor: '#7ac7ff',
    accentSideColor: '#4690d8',
  },
  {
    id: 'dafeiyu',
    name: '大肥鱼',
    emoji: '🐳',
    builtin: true,
    furColor: '#2957a4',
    eyeColorTop: '#2563eb',
    accentColor: '#5cc8ff',
    accentSideColor: '#2563eb',
  },
  {
    id: 'shiba-inu',
    name: '柴犬',
    emoji: '🐕',
    builtin: true,
    furColor: '#e2a45c',
    outlineColor: '#7a5226',
    pattern: 'tuxedo',
    bellyBibColor: '#f7f1e0',
    earOuterColor: '#d18f42',
    earInnerColor: '#f0a9a0',
    tailColor: '#e2a45c',
    tailTipColor: '#f7f1e0',
    tailFluffy: true,
    eyeColorTop: '#5a3d22',
    pupilShape: 'round',
    noseShape: 'wide',
    noseScale: 0.78,
    noseColor: '#3c2b22',
    mouthShape: 'smile',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    armColor: '#e2a45c',
    pawColor: '#f7f1e0',
    accentColor: '#f0b45a',
    accentSideColor: '#c07f2c',
    faceShape: 'fox',
    earShape: 'tall',
    earScale: 0.86,
    earTilt: 0.04,
    morphology: 'dog',
    bodyLengthScale: 1.0,
    snoutLength: 0.34,
    snoutColor: '#f7f1e0',
    tailShape: 'curl',
    tailLengthScale: 0.80,
    eyebrowDots: true,
    eyebrowDotColor: '#f7f1e0',
    bodyChubbiness: 1.02,
  },
  {
    id: 'corgi',
    name: '柯基',
    emoji: '🐶',
    builtin: true,
    furColor: '#efb060',
    outlineColor: '#7d5424',
    pattern: 'tuxedo',
    bellyBibColor: '#f9f4e8',
    earOuterColor: '#df9f48',
    earInnerColor: '#f9e6c8',
    tailColor: '#efb060',
    tailTipColor: '#efb060',
    eyeColorTop: '#4a3520',
    pupilShape: 'round',
    noseShape: 'wide',
    noseScale: 0.82,
    noseColor: '#3c2b22',
    mouthShape: 'smile',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    armColor: '#efb060',
    pawColor: '#f9f4e8',
    accentColor: '#ffc36b',
    accentSideColor: '#c9852e',
    faceShape: 'round',
    headWidth: 1.12,
    earShape: 'tall',
    earScale: 1.02,
    earSpacing: 0.94,
    eyeCatchlight: true,
    eyeScale: 1.06,
    blushAlways: true,
    blushColor: '#f2988f',
    blushScale: 1.15,
    morphology: 'dog',
    bodyLengthScale: 1.08,
    snoutLength: 0.36,
    snoutColor: '#f9f4e8',
    tailShape: 'stub',
    tailLengthScale: 0.60,
    legLengthScale: 0.62,
    faceBlaze: true,
    bodyChubbiness: 1.25,
  },
  {
    id: 'golden',
    name: '金毛',
    emoji: '🦮',
    builtin: true,
    furColor: '#e6c184',
    outlineColor: '#a5813f',
    pattern: 'solid',
    earOuterColor: '#d0a25c',
    earInnerColor: '#d9b98a',
    tailColor: '#e6c184',
    tailFluffy: true,
    eyeColorTop: '#5c4630',
    pupilShape: 'round',
    noseShape: 'wide',
    noseScale: 0.85,
    noseColor: '#33261c',
    mouthShape: 'blep',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    armColor: '#e6c184',
    pawColor: '#f5e9d2',
    accentColor: '#eecb8e',
    accentSideColor: '#bd944e',
    faceShape: 'oval',
    earShape: 'floppy',
    earScale: 1.0,
    earTilt: 0.02,
    morphology: 'dog',
    bodyLengthScale: 1.12,
    snoutLength: 0.52,
    snoutColor: '#f5e9d2',
    tailShape: 'plume',
    tailLengthScale: 1.05,
    bodyChubbiness: 1.05,
  },
  {
    id: 'schnauzer',
    name: '雪纳瑞',
    emoji: '🐕',
    builtin: true,
    furColor: '#4f5057',
    outlineColor: '#2e2f34',
    pattern: 'tuxedo',
    bellyBibColor: '#d9d7d0',
    earOuterColor: '#3f4046',
    earInnerColor: '#43444a',
    tailColor: '#4f5057',
    tailTipColor: '#4f5057',
    eyeColorTop: '#4d3d28',
    pupilShape: 'round',
    noseShape: 'wide',
    noseScale: 0.80,
    noseColor: '#211e1b',
    mouthShape: 'smile',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    armColor: '#4f5057',
    pawColor: '#d9d7d0',
    accentColor: '#8f9098',
    accentSideColor: '#3f4046',
    faceShape: 'square',
    headWidth: 1.05,
    earShape: 'folded',
    earScale: 0.68,
    earSpacing: 0.88,
    earTilt: 0.08,
    eyebrowStyle: 'thick',
    eyebrowColor: '#f2f0ea',
    eyebrowDots: true,
    eyebrowDotColor: '#f2f0ea',
    morphology: 'dog',
    bodyLengthScale: 0.94,
    snoutLength: 0.42,
    snoutColor: '#e8e6df',
    muzzleTuft: true,
    muzzleTuftColor: '#f2f0ea',
    tailShape: 'stub',
    tailLengthScale: 0.65,
    legLengthScale: 0.92,
  },
  // 原创 CC0 角色：圆滚滚奶白熊猫「团子」。参数化矢量绘制，不含任何第三方素材。
  {
    id: 'mochi-panda',
    name: '团子',
    emoji: '🐼',
    builtin: true,
    furColor: '#FAF6F0',
    outlineColor: '#4A3A32',
    pattern: 'solid',
    earOuterColor: '#4A3A32',
    earInnerColor: '#8A6A58',
    tailColor: '#FAF6F0',
    tailFluffy: false,
    eyeColorTop: '#3E2E28',
    eyeCatchlight: true,
    pupilShape: 'round',
    noseShape: 'small',
    noseScale: 0.78,
    noseColor: '#5A3F34',
    mouthShape: 'smile',
    blushAlways: true,
    blushColor: '#F3A0B4',
    blushScale: 1.2,
    armColor: '#FAF6F0',
    pawColor: '#FAF6F0',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    accentColor: '#F58FA8',
    accentSideColor: '#D9708C',
    faceShape: 'round',
    headWidth: 1.18,
    earShape: 'round',
    earScale: 0.92,
    earSpacing: 1.06,
    bodyChubbiness: 1.20,
    tailShape: 'stub',
    tailLengthScale: 0.40,
  },
  // 原创 CC0 角色：焦糖棕小熊「可可」。参数化矢量绘制，不含任何第三方素材。
  {
    id: 'cocoa-bear',
    name: '可可',
    emoji: '🧸',
    builtin: true,
    furColor: '#C68A64',
    outlineColor: '#5A3A2A',
    pattern: 'solid',
    earOuterColor: '#A9704E',
    earInnerColor: '#D9A883',
    tailColor: '#C68A64',
    tailFluffy: false,
    eyeColorTop: '#3B2A20',
    eyeCatchlight: true,
    pupilShape: 'round',
    noseShape: 'round',
    noseScale: 0.72,
    noseColor: '#4A3226',
    mouthShape: 'open',
    mouthScale: 0.85,
    blushAlways: true,
    blushColor: '#F2A267',
    blushScale: 1.1,
    armColor: '#C68A64',
    pawColor: '#C68A64',
    whiskerColor: 'rgba(0, 0, 0, 0)',
    whiskerLength: 0,
    accentColor: '#E9A267',
    accentSideColor: '#B87342',
    faceShape: 'round',
    headWidth: 1.14,
    earShape: 'round',
    earScale: 0.86,
    earSpacing: 1.04,
    bodyChubbiness: 1.18,
    tailShape: 'stub',
    tailLengthScale: 0.35,
  },
  // 毛绒挂饰系列（小黑猫挂饰 1:1 还原，安卓端 BUILTIN_WEB_CATS 共享）。
  ...PLUSH_CHARM_CATS,
];

