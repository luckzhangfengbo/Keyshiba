export type NameTagStrap = 'red' | 'blue' | 'caramel' | 'pink' | 'green' | 'black' | 'steelchain' | 'chain' | 'christmas';
export type NameTagSize = 'compact' | 'standard' | 'large';
export type NameTagFontStyle = 'rounded' | 'pixel' | 'serif' | 'hand';

export interface CatNameTagConfig {
  enabled: boolean;
  collarEnabled?: boolean;
  name: string;
  /** 围巾颜色：固定色（red/blue/pink/green…）或 'none'（跟随角色 accent 配色）。 */
  strap: NameTagStrap | 'none';
  withBell: boolean;
  size: NameTagSize;
  fontStyle: NameTagFontStyle;
  showPawIcon: boolean;
}

export interface CatNameTagEntry {
  hidden?: boolean;
  name: string;
}

export type CatNameTagMap = Record<string, CatNameTagEntry>;

export const DEFAULT_CAT_TAG_NAMES: Record<string, string> = {
  black: 'KeyShiba',
  ragdoll: '朵朵',
  'orange-tabby': '大橘',
  tabby: '虎斑',
  calico: '花卷',
  tuxedo: '奥利奥',
  siamese: '煤球',
  corgi: '短腿',
  'mochi-panda': '团子',
  'cocoa-bear': '可可',
};

export const DEFAULT_CAT_TAG_NAMES_EN: Record<string, string> = {
  black: 'KeyShiba',
  ragdoll: 'Latte',
  'orange-tabby': 'Mango',
  tabby: 'Tiger',
  calico: 'Mochi',
  tuxedo: 'Oreo',
  siamese: 'Mocha',
  corgi: 'Corky',
  'mochi-panda': 'Dango',
  'cocoa-bear': 'Cocoa',
};

export function isChineseTagLocale(locale?: string | null): boolean {
  let raw = (locale || '').trim();
  if (!raw || raw.toLowerCase() === 'auto') {
    if (typeof document !== 'undefined' && document.documentElement?.lang) {
      raw = document.documentElement.lang;
    } else if (typeof navigator !== 'undefined') {
      raw = navigator.languages?.[0] || navigator.language || '';
    }
  }
  const primary = raw.replace(/_/g, '-').toLowerCase().split('-')[0];
  return primary === 'zh';
}

export const DEFAULT_CAT_NAME_TAG: CatNameTagConfig = {
  enabled: false,
  name: 'KeyShiba',
  strap: 'red',
  withBell: true,
  size: 'standard',
  fontStyle: 'rounded',
  showPawIcon: false,
};

export interface NameTagMaterialPalette {
  baseTop: string;
  baseMid: string;
  baseBottom: string;
  rimColor: string;
  rimHighlight: string;
  borderColor: string;
  textColor: string;
  textOutlineColor: string;
  pawColor: string;
  ringColor: string;
  isDarkFace: boolean;
  specStrength: number;
  rimStrength: number;
  specPower: number;
  grainKind: 'brushed' | 'enamel';
}

/** 鱼牌固定质感：拉丝钛钢银（原「围巾材质」功能已移除，保留单一调色板供 2D/3D 渲染使用）。 */
export const NAME_TAG_PALETTE: NameTagMaterialPalette = {
  baseTop: '#f8fbff',
  baseMid: '#dce4ef',
  baseBottom: '#bcc6d6',
  rimColor: '#919db0',
  rimHighlight: '#ffffff',
  borderColor: 'rgba(38, 48, 64, 0.42)',
  textColor: '#090d14',
  textOutlineColor: 'rgba(255, 255, 255, 0.84)',
  pawColor: 'rgba(24, 34, 50, 0.72)',
  ringColor: '#cfd8e4',
  isDarkFace: false,
  specStrength: 0.36,
  rimStrength: 0.28,
  specPower: 36,
  grainKind: 'brushed',
};

export interface NameTagStrapStyle {
  id: NameTagStrap;
  label: string;
  color: string;
  edgeColor: string;
  isChain?: boolean;
  chainColor?: string;
  chainHighlight?: string;
}

export const NAME_TAG_STRAPS: Record<NameTagStrap, NameTagStrapStyle> = {
  red: { id: 'red', label: '朱砂红', color: '#c9382e', edgeColor: '#8d1f18' },
  blue: { id: 'blue', label: '雾霾蓝', color: '#477cc0', edgeColor: '#2b548a' },
  caramel: { id: 'caramel', label: '焦糖小皮', color: '#b56a35', edgeColor: '#7a421b' },
  pink: { id: 'pink', label: '樱花粉', color: '#e47c99', edgeColor: '#b5506d' },
  green: { id: 'green', label: '松叶绿', color: '#458f5f', edgeColor: '#2a613d' },
  black: { id: 'black', label: '曜石黑', color: '#242730', edgeColor: '#0f1116' },
  steelchain: {
    id: 'steelchain',
    label: '银色钢珠链',
    color: '#cfd8e4',
    edgeColor: '#7c8799',
    isChain: true,
    chainColor: '#cfd8e4',
    chainHighlight: '#ffffff',
  },
  chain: {
    id: 'chain',
    label: '细金珠链',
    color: '#e2b855',
    edgeColor: '#a87f24',
    isChain: true,
    chainColor: '#e4bd5c',
    chainHighlight: '#fff6d4',
  },
  christmas: {
    id: 'christmas',
    label: '圣诞红条纹',
    color: '#c43b31',
    edgeColor: '#8f2a23',
  },
};

export const NAME_TAG_SIZE_SCALE: Record<NameTagSize, number> = {
  compact: 0.86,
  standard: 1.0,
  large: 1.18,
};

export function sanitizeTagName(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  return Array.from(trimmed).slice(0, 8).join('');
}

export function getDefaultCatTagName(
  catId: string | undefined,
  customCatName?: string,
  builtin = true,
  locale?: string | null,
): string {
  const id = (catId || 'black').trim();
  if (id === 'dafeiyu') return '';
  const table = isChineseTagLocale(locale) ? DEFAULT_CAT_TAG_NAMES : DEFAULT_CAT_TAG_NAMES_EN;
  if (Object.prototype.hasOwnProperty.call(table, id)) {
    return table[id];
  }
  if (!builtin && customCatName) {
    return sanitizeTagName(customCatName);
  }
  return '';
}

export function resolveCatNameTagEntry(
  catId: string | undefined,
  catNameTags: CatNameTagMap | undefined,
  customCatName?: string,
  builtin = true,
  locale?: string | null,
): CatNameTagEntry {
  const id = (catId || 'black').trim();
  if (id === 'dafeiyu') {
    return { name: '' };
  }
  const saved =
    catNameTags && Object.prototype.hasOwnProperty.call(catNameTags, id)
      ? catNameTags[id]
      : undefined;
  if (saved) {
    return {
      hidden: saved.hidden === true,
      name: sanitizeTagName(saved.name ?? ''),
    };
  }
  return {
    name: getDefaultCatTagName(id, customCatName, builtin, locale),
  };
}

export function buildNameTagConfigForCat(opts: {
  catId: string | undefined;
  customCatName?: string;
  builtin?: boolean;
  collarColor: string | undefined;
  catNameTags: CatNameTagMap | undefined;
  overrideName?: string | null;
  locale?: string | null;
}): CatNameTagConfig {
  const id = (opts.catId || 'black').trim();
  const isDafeiyu = id === 'dafeiyu';
  const entry = resolveCatNameTagEntry(
    id,
    opts.catNameTags,
    opts.customCatName,
    opts.builtin !== false,
    opts.locale,
  );
  const resolvedName =
    opts.overrideName !== undefined && opts.overrideName !== null
      ? sanitizeTagName(opts.overrideName)
      : entry.name;
  const collar =
    opts.collarColor === 'red' ||
    opts.collarColor === 'blue' ||
    opts.collarColor === 'pink' ||
    opts.collarColor === 'green' ||
    opts.collarColor === 'christmas'
      ? opts.collarColor
      : 'none';
  // KeyShiba: 围巾为常驻配饰——选色=固定色，无=跟随角色配色（大肥鱼除外）。
  const collarEnabled = !isDafeiyu;
  const enabled = collarEnabled && !entry.hidden && resolvedName.length > 0;
  return {
    enabled,
    collarEnabled,
    name: resolvedName,
    strap: collar,
    withBell: true,
    size: 'standard',
    fontStyle: 'rounded',
    showPawIcon: false,
  };
}

export function getTagFontFamily(style: NameTagFontStyle): string {
  switch (style) {
    case 'pixel':
      return '"Consolas", "JetBrains Mono", "Courier New", "Microsoft YaHei UI", monospace';
    case 'serif':
      return '"Noto Serif SC", "Songti SC", "SimSun", Georgia, serif';
    case 'hand':
      return '"YouYuan", "PingFang SC", "KaiTi", "Microsoft YaHei UI", sans-serif';
    case 'rounded':
    default:
      return '"PingFang SC", "Microsoft YaHei UI", "Hiragino Sans GB", "Segoe UI", system-ui, sans-serif';
  }
}

export function drawMiniPawVector(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
): void {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(cx, cy + r * 0.28, r * 0.62, r * 0.46, 0, 0, Math.PI * 2);
  g.fill();
  const toes: Array<[number, number, number, number, number]> = [
    [-0.64, -0.22, 0.24, 0.30, -0.35],
    [-0.22, -0.52, 0.24, 0.32, -0.10],
    [0.22, -0.52, 0.24, 0.32, 0.10],
    [0.64, -0.22, 0.24, 0.30, 0.35],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    g.beginPath();
    g.ellipse(cx + tx * r, cy + ty * r, rx * r, ry * r, rot, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function paintMaterialSurface(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: NameTagMaterialPalette,
): void {
  const grad = g.createLinearGradient(0, 0, w * 0.32, h);
  grad.addColorStop(0.0, pal.baseTop);
  grad.addColorStop(0.50, pal.baseMid);
  grad.addColorStop(1.0, pal.baseBottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  if (pal.grainKind === 'brushed') {
    g.save();
    for (let y = 4; y < h; y += 5) {
      g.fillStyle = y % 10 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(20,24,32,0.025)';
      g.fillRect(0, y, w, 1.5);
    }
    const sheen = g.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0.0, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1.0, 'rgba(0,0,0,0.06)');
    g.fillStyle = sheen;
    g.fillRect(0, 0, w, h);
    g.restore();
  } else {
    const dome = g.createLinearGradient(0, 0, 0, h);
    dome.addColorStop(0.0, 'rgba(255, 255, 255, 0.22)');
    dome.addColorStop(0.28, 'rgba(255, 255, 255, 0.02)');
    dome.addColorStop(0.82, 'rgba(0, 0, 0, 0.02)');
    dome.addColorStop(1.0, 'rgba(0, 0, 0, 0.12)');
    g.fillStyle = dome;
    g.fillRect(0, 0, w, h);
  }
}

export function drawEngravedTextFitted(
  g: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  maxFontPx: number,
  minFontPx: number,
  fontStyle: NameTagFontStyle,
  pal: NameTagMaterialPalette,
  weight = 700,
): number {
  const family = getTagFontFamily(fontStyle);
  const display = text || 'KeyShiba';
  const isSmallCanvas = maxFontPx < 32;
  const effectiveWeight = isSmallCanvas ? Math.min(weight, 700) : Math.min(weight, 800);
  const fitStep = isSmallCanvas ? 0.5 : 2;

  let fontPx = maxFontPx;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  while (fontPx > minFontPx) {
    g.font = `${effectiveWeight} ${fontPx}px ${family}`;
    if (g.measureText(display).width <= maxWidth) break;
    fontPx = Math.max(minFontPx, fontPx - fitStep);
  }
  g.font = `${effectiveWeight} ${fontPx}px ${family}`;
  g.lineJoin = 'round';
  g.lineCap = 'round';

  if (isSmallCanvas) {
    // 2D logical canvas (~9–15px): NEVER add black thickening stroke (which blobs CJK glyphs).
    // Draw only a razor-thin proportional contrast halo behind crisp 700-weight fillText.
    g.strokeStyle = pal.textOutlineColor;
    g.lineWidth = Math.max(0.55, Math.min(1.15, fontPx * 0.085));
    g.strokeText(display, cx, cy + fontPx * 0.03, maxWidth);

    g.fillStyle = pal.textColor;
    g.fillText(display, cx, cy, maxWidth);
    return fontPx;
  }

  // High-resolution 3D texture canvas (512×288, ~58–138px): strictly proportional halo + whisper bolding
  g.strokeStyle = pal.textOutlineColor;
  g.lineWidth = fontPx * 0.068;
  g.strokeText(display, cx, cy + fontPx * 0.018, maxWidth);

  const extraBoldRatio = fontStyle === 'serif' || fontStyle === 'hand' ? 0.032 : 0.012;
  if (extraBoldRatio > 0) {
    g.strokeStyle = pal.textColor;
    g.lineWidth = fontPx * extraBoldRatio;
    g.strokeText(display, cx, cy, maxWidth);
  }

  g.fillStyle = pal.textColor;
  g.fillText(display, cx, cy, maxWidth);
  return fontPx;
}

/**
 * Generates a razor-sharp 512×288 Canvas texture for KeyShiba's signature 小鱼干猫牌 (Little Fish Cat Tag).
 */
export function buildFishTagFaceCanvas(cfg: CatNameTagConfig): HTMLCanvasElement {
  const pal = NAME_TAG_PALETTE;
  const name = sanitizeTagName(cfg.name) || 'KeyShiba';
  const W = 512;
  const H = 288;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;

  paintMaterialSurface(g, W, H, pal);

  g.save();
  // Clean perimeter outline around fish body
  g.strokeStyle = pal.borderColor;
  g.lineWidth = 6;
  g.beginPath();
  g.ellipse(W * 0.405, H * 0.51, W * 0.345, H * 0.415, 0, 0, Math.PI * 2);
  g.stroke();

  // Cute fish eye dot near head (left)
  g.fillStyle = pal.textColor;
  g.beginPath();
  g.arc(W * 0.115, H * 0.47, 9.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = pal.textOutlineColor;
  g.beginPath();
  g.arc(W * 0.111, H * 0.455, 3, 0, Math.PI * 2);
  g.fill();

  // Delicate tail fin lines on right tail
  g.strokeStyle = pal.borderColor;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(W * 0.79, H * 0.50);
  g.lineTo(W * 0.92, H * 0.34);
  g.moveTo(W * 0.80, H * 0.50);
  g.lineTo(W * 0.93, H * 0.50);
  g.moveTo(W * 0.79, H * 0.50);
  g.lineTo(W * 0.92, H * 0.66);
  g.stroke();

  if (cfg.showPawIcon) {
    drawMiniPawVector(g, W * 0.44, H * 0.225, 17, pal.pawColor);
  }
  drawEngravedTextFitted(
    g,
    name,
    W * 0.44,
    cfg.showPawIcon ? H * 0.58 : H * 0.525,
    W * 0.59,
    142,
    58,
    cfg.fontStyle,
    pal,
    900,
  );
  g.restore();

  return c;
}

export function buildFishTagBackCanvas(): HTMLCanvasElement {
  const pal = NAME_TAG_PALETTE;
  const W = 256;
  const H = 144;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  paintMaterialSurface(g, W, H, pal);
  drawMiniPawVector(g, W * 0.42, H * 0.50, 20, pal.pawColor);
  return c;
}
