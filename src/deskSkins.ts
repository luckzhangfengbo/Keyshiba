/**
 * 键盘 / 鼠标皮肤目录（皮肤 Tab 数据源）。
 *
 * - `classic` 完整复刻改动前的绘制配色（macbook 黑/白 finish + 非 mac 灰白键帽 + 白色椭圆鼠标），
 *   `resolveKeyboardPalette(skinId, isMac, white)` 在 classic 时回退 `macbookFinish.ts` 的现有逻辑。
 * - 主题皮肤参照键帽圈真实流行套件配色（GMK Noel / 新春红包 / Olivia / Striker / 9009 / Bento / Analog Dreams），
 *   单套色板同时适用于 mac 与非 mac 键盘布局，以及 2D（catEngine）与 3D（catEngine3d + keyboard3d）两条渲染路径。
 * - 每款主题自带：专属鼠标造型（mouseShape）、主题桌垫（mat）、可选分体键盘（split）与同色腕托（wristRest）。
 * - 按键按压高亮与鼠标按压色仍取角色 accent（getMouseButtonColors / drawSingleKey 既有行为），不随皮肤变化。
 */

export type DeskMouseShape =
  | 'oval'
  | 'gift'
  | 'hongbao'
  | 'basketball'
  | 'retroball'
  | 'onigiri'
  | 'cassette'
  | 'pumpkin';

export type DeskMatMotif =
  | 'snow'
  | 'clouds'
  | 'petals'
  | 'hex'
  | 'dots'
  | 'bento'
  | 'grid'
  | 'deepsea'
  | 'grape'
  | 'spooky';

/**
 * 键盘外壳形态。参数只影响外壳/键帽的圆角与厚度这类纯视觉量，
 * 不改变任何按键坐标与命中检测，因此 2D/3D/缩略图三端可安全共用。
 */
export type DeskKeyboardShape = 'classic' | 'squircle' | 'rounded' | 'retro' | 'low';

export interface DeskKeyboardShapeProfile {
  /** 2D 外壳梯形圆角 */
  shellRadius: number;
  /** 2D 定位板圆角 */
  plateRadius: number;
  /** 2D 键帽圆角 */
  capRadius: number;
  /** 2D 键帽侧面下移量 */
  capDrop: number;
  /** 3D 外壳圆角（世界单位） */
  radius3d: number;
  /** 3D 外壳板厚系数（1 = 当前默认厚度） */
  height3d: number;
}

export const KEYBOARD_SHAPE_PROFILES: Record<DeskKeyboardShape, DeskKeyboardShapeProfile> = {
  classic: { shellRadius: 6.5, plateRadius: 3.5, capRadius: 1.8, capDrop: 1.4, radius3d: 0.068, height3d: 1 },
  squircle: { shellRadius: 3, plateRadius: 2, capRadius: 0.9, capDrop: 1.2, radius3d: 0.032, height3d: 1.06 },
  rounded: { shellRadius: 18, plateRadius: 14, capRadius: 5.2, capDrop: 2.2, radius3d: 0.15, height3d: 0.92 },
  retro: { shellRadius: 11, plateRadius: 8, capRadius: 3.4, capDrop: 2.8, radius3d: 0.095, height3d: 1.22 },
  low: { shellRadius: 4.5, plateRadius: 2.5, capRadius: 1.2, capDrop: 0.5, radius3d: 0.04, height3d: 0.6 },
};

export function keyboardShapeProfile(shape: DeskKeyboardShape | undefined): DeskKeyboardShapeProfile {
  return KEYBOARD_SHAPE_PROFILES[shape ?? 'classic'] ?? KEYBOARD_SHAPE_PROFILES.classic;
}

/** 键盘灯光效果预设（2D/3D 双引擎 + 自捏键鼠编辑器共用）。 */
export type DeskLightingEffect =
  | 'off'
  | 'press'
  | 'rainbow'
  | 'aurora'
  | 'leds'
  | 'neon'
  | 'bubbles'
  | 'petals'
  | 'burst';

export const DESK_LIGHTING_EFFECTS: DeskLightingEffect[] = [
  'off',
  'press',
  'rainbow',
  'aurora',
  'leds',
  'neon',
  'bubbles',
  'petals',
  'burst',
];

/**
 * 键盘灯光配置：挂在 DeskSkin / DeskLook 上随皮肤走。
 * - `color` 主色（HEX），press/neon 的光晕色、rainbow 的辅助色、aurora 的第二色。
 * - `intensity` 强度系数（0.2-1.6），缩放光晕 alpha 与环境光亮度。
 */
export interface DeskLighting {
  effect: DeskLightingEffect;
  color: string;
  intensity: number;
}

export const DEFAULT_LIGHTING_COLOR = '#66e0ff';

/** 白名单清洗灯光配置：字段缺失/非法时整体回退为关闭，保证旧数据零影响。 */
export function normalizeDeskLighting(raw: unknown): DeskLighting | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<DeskLighting>;
  if (!DESK_LIGHTING_EFFECTS.includes(obj.effect as DeskLightingEffect)) return undefined;
  if (obj.effect === 'off') return undefined;
  const color = typeof obj.color === 'string' && /^#[0-9a-f]{6}$/i.test(obj.color) ? obj.color : DEFAULT_LIGHTING_COLOR;
  const intensity =
    typeof obj.intensity === 'number' && Number.isFinite(obj.intensity)
      ? Math.min(1.6, Math.max(0.2, obj.intensity))
      : 1;
  return { effect: obj.effect as DeskLightingEffect, color, intensity };
}

/** 亚克力立牌：贴一张 PNG 立在键盘角落（复用饰品同款异形抠图）。 */
export interface DeskStandee {
  /** 抠图后的透明底 PNG data URL（<=512KB）。 */
  image: string;
  /** 画框样式。 */
  frame: DeskStandeeFrame;
  /** 摆放侧：左角 / 右角。 */
  side: 'left' | 'right';
}

export const DESK_STANDEE_FRAMES = ['none', 'round', 'heart', 'bubble', 'photo'] as const;
export type DeskStandeeFrame = (typeof DESK_STANDEE_FRAMES)[number];

export const DESK_STANDEE_IMAGE_MAX_LENGTH = 512 * 1024;

export interface DeskKeyboardPalette {
  /** 键帽顶面（mac: finish.top / 非 mac: '#f8f8f5'） */
  capTop: string;
  /** 键帽侧面（mac: finish.side / 非 mac: '#d0d2cc'） */
  capSide: string;
  /** 键帽字符色（mac: finish.ink / 非 mac: '#2c2f36'） */
  capInk: string;
  /** 按压时字符色（原 '#111214'） */
  pressedInk: string;
  /** accent==='mod' 修饰键顶/侧色 */
  modTop: string;
  modSide: string;
  /** accent==='orange' 强调键顶/侧色 */
  orangeTop: string;
  orangeSide: string;
  /** 内托板（finish.plate / '#d4d6d1'） */
  plate: string;
  /** 外壳（finish.shell / '#24262c'） */
  shell: string;
  /** 外壳描边（原 '#363840'） */
  shellEdge: string;
  /** 外壳投影底色（原 '#191a1e'） */
  underShadow: string;
  /** 3D 键帽侧面（classic mac: finish.side / classic 非 mac: '#18191c'） */
  side3d: string;
  /** 3D 底座（classic mac: finish.base / classic 非 mac: '#202229'） */
  base3d: string;
  /** 3D 顶框（classic mac: finish.bezel / classic 非 mac: '#2c2f38'） */
  bezel3d: string;
  /** 3D 托板（classic mac: finish.plate / classic 非 mac: '#181a20'） */
  plate3d: string;
}

export interface DeskMousePalette {
  /** 底部基座边缘（原 '#c8cac4'） */
  base: string;
  /** 壳体渐变顶/底（原 '#ecece7' → '#f4f4f0'） */
  palmTop: string;
  palmBottom: string;
  /** 左右键面板（原 '#fafaf7'） */
  button: string;
  /** 横缝线 / 中缝线描边 */
  seam: string;
  seamStrong: string;
  /** 滚轮槽 / 滚轮（原 '#2d2f36' / '#6b6f78'） */
  wheelHousing: string;
  wheel: string;
  /** 外轮廓描边（原 '#2b2d34'） */
  outline: string;
  /** L/R 字符色（原 'rgba(72, 76, 86, 0.56)'） */
  legend: string;
  /** 主题造型主装饰色（丝带 / 封口 / 缝线 / 海苔等） */
  trim?: string;
  /** 主题造型次装饰色（蝴蝶结 / 芝麻 / 标签等） */
  trim2?: string;
}

export interface DeskMatPalette {
  /** 垫底色（analog 支持 baseGradient 渐变） */
  base: string;
  baseGradient?: [string, string] | null;
  /** 包边色 */
  edge: string;
  /** 程序化纹样 */
  motif: DeskMatMotif;
  motifColors: string[];
  /** 自己上传的桌垫图案（data URL），盖在底色之上、纹样之下 */
  artImage?: string;
}

export interface DeskSkin {
  id: string;
  /** i18n key，如 menu.skin_christmas */
  nameKey: string;
  /** i18n key，如 menu.skin_desc_christmas */
  descKey?: string;
  keyboard: DeskKeyboardPalette;
  mouse: DeskMousePalette;
  /** 鼠标造型（classic/olivia 为经典椭圆，其余为专属主题造型） */
  mouseShape: DeskMouseShape;
  /** 键盘外壳形态（缺省 = classic，保持内置皮肤与旧存档外观不变） */
  keyboardShape?: DeskKeyboardShape;
  /** 主题桌垫（classic 无桌垫） */
  mat: DeskMatPalette | null;
  /** 分体键盘（左右分体 + 缝隙螺旋航空线） */
  split?: { cableColor: string };
  /** 同色腕托主色（null = 无腕托） */
  wristRest?: string | null;
  /** 键盘灯光效果（缺省 = 无灯光，保持内置皮肤与旧存档外观不变） */
  lighting?: DeskLighting;
  /** 键盘角落亚克力立牌（缺省 = 无立牌） */
  standee?: DeskStandee;
  /** 菜单卡片预览色板（键盘网格 / 鼠标网格各一份） */
  kbPreview: string[];
  mousePreview: string[];
  /** 运行时注册的自捏键鼠方案（不写进内置目录） */
  custom?: boolean;
}

const CLASSIC_KB_COMMON = {
  pressedInk: '#111214',
  modTop: '#efefeb',
  modSide: '#c7c9c3',
  orangeTop: '#f4a524',
  orangeSide: '#c27a10',
  shellEdge: '#363840',
  underShadow: '#191a1e',
};

const CLASSIC_KB_MAC: DeskKeyboardPalette = {
  ...CLASSIC_KB_COMMON,
  capTop: '#27282c',
  capSide: '#141519',
  capInk: '#f1f1f3',
  plate: '#35363b',
  shell: '#a5a8b0',
  side3d: '#141519',
  base3d: '#737781',
  bezel3d: '#b2b5bd',
  plate3d: '#35363b',
};

const CLASSIC_KB_WHITE: DeskKeyboardPalette = {
  ...CLASSIC_KB_COMMON,
  capTop: '#f7f7f5',
  capSide: '#c2c5c8',
  capInk: '#2b3036',
  plate: '#9a9ea4',
  shell: '#d5d8da',
  side3d: '#c2c5c8',
  base3d: '#a7adb1',
  bezel3d: '#e0e2e3',
  plate3d: '#9a9ea4',
};

/** 非 mac（65/98/108）布局的既有固定配色 */
const CLASSIC_KB_GENERIC: DeskKeyboardPalette = {
  ...CLASSIC_KB_COMMON,
  capTop: '#f8f8f5',
  capSide: '#d0d2cc',
  capInk: '#2c2f36',
  plate: '#d4d6d1',
  shell: '#24262c',
  side3d: '#18191c',
  base3d: '#202229',
  bezel3d: '#2c2f38',
  plate3d: '#181a20',
};

const CLASSIC_MOUSE: DeskMousePalette = {
  base: '#c8cac4',
  palmTop: '#ecece7',
  palmBottom: '#f4f4f0',
  button: '#fafaf7',
  seam: 'rgba(42, 45, 52, 0.56)',
  seamStrong: 'rgba(42, 45, 52, 0.66)',
  wheelHousing: '#2d2f36',
  wheel: '#6b6f78',
  outline: '#2b2d34',
  legend: 'rgba(72, 76, 86, 0.56)',
};

export const DESK_SKIN_ORDER = [
  'classic',
  'christmas',
  'halloween',
  'cny',
  'olivia',
  'striker',
  'retro',
  'bento',
  'analog',
  'abyss',
  'grape',
] as const;
export type BuiltinDeskSkinId = (typeof DESK_SKIN_ORDER)[number];
/** 内置 id 保留字面量提示，同时允许工坊自捏键鼠的运行时 id。 */
export type DeskSkinId = BuiltinDeskSkinId | (string & {});

export const deskSkins: Record<DeskSkinId, DeskSkin> = {
  classic: {
    id: 'classic',
    nameKey: 'menu.skin_classic',
    keyboard: CLASSIC_KB_MAC, // 占位；classic 走 resolveKeyboardPalette 分支，不会直接读本条
    mouse: CLASSIC_MOUSE,
    mouseShape: 'oval',
    mat: null,
    wristRest: null,
    kbPreview: ['#27282c', '#f8f8f5', '#d4d6d1', '#24262c'],
    mousePreview: ['#ecece7', '#fafaf7', '#6b6f78', '#2b2d34'],
  },

  // GMK Noel：奶白主键 + 正红修饰 + 深绿强调，配礼物盒鼠标与雪地桌垫
  christmas: {
    id: 'christmas',
    nameKey: 'menu.skin_christmas',
    descKey: 'menu.skin_desc_christmas',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#f6f1e6',
      capSide: '#d9d0bd',
      capInk: '#3e3a33',
      modTop: '#c43b31',
      modSide: '#8f2a23',
      orangeTop: '#2f6b4f',
      orangeSide: '#1f4c38',
      plate: '#b6ac97',
      shell: '#e7dfcd',
      shellEdge: '#7a725f',
      underShadow: '#3a362c',
      side3d: '#d9d0bd',
      base3d: '#e0d8c5',
      bezel3d: '#efe8d8',
      plate3d: '#b6ac97',
    },
    mouse: {
      base: '#8f2a23',
      palmTop: '#d8453c',
      palmBottom: '#b93730',
      button: '#f3ead8',
      seam: 'rgba(90, 31, 26, 0.62)',
      seamStrong: 'rgba(90, 31, 26, 0.72)',
      wheelHousing: '#5a1f1a',
      wheel: '#e8b45c',
      outline: '#5a1f1a',
      legend: 'rgba(243, 234, 216, 0.9)',
      trim: '#f3ead8',
      trim2: '#2f6b4f',
    },
    mouseShape: 'gift',
    mat: {
      base: '#eef3f6',
      edge: '#c43b31',
      motif: 'snow',
      motifColors: ['#ffffff', '#c43b31', '#2f6b4f'],
    },
    wristRest: '#c43b31',
    kbPreview: ['#e7dfcd', '#f6f1e6', '#c43b31', '#2f6b4f'],
    mousePreview: ['#d8453c', '#f3ead8', '#e8b45c', '#5a1f1a'],
  },

  // 南瓜之夜 Pumpkin Night：炭紫主键 + 南瓜橙修饰 + 鬼火绿强调，配南瓜灯鼠标与蛛网桌垫
  halloween: {
    id: 'halloween',
    nameKey: 'menu.skin_halloween',
    descKey: 'menu.skin_desc_halloween',
    keyboard: {
      pressedInk: '#1a1220',
      capTop: '#2c2733',
      capSide: '#1b1721',
      capInk: '#f3e7ce',
      modTop: '#e8792b',
      modSide: '#c25a16',
      orangeTop: '#8fd14a',
      orangeSide: '#5fa328',
      plate: '#4a2f63',
      shell: '#3a2550',
      shellEdge: '#5e3a7c',
      underShadow: '#120a1c',
      side3d: '#1b1721',
      base3d: '#2a1738',
      bezel3d: '#3a2550',
      plate3d: '#4a2f63',
    },
    mouse: {
      base: '#8a3e10',
      palmTop: '#f08a2e',
      palmBottom: '#c25a16',
      button: '#2b1a10',
      seam: 'rgba(43, 26, 16, 0.62)',
      seamStrong: 'rgba(43, 26, 16, 0.74)',
      wheelHousing: '#2b1a10',
      wheel: '#a8e05f',
      outline: '#3a1e08',
      legend: 'rgba(243, 231, 206, 0.85)',
      trim: '#2b1a10',
      trim2: '#86c24a',
    },
    mouseShape: 'pumpkin',
    mat: {
      base: '#231a2e',
      edge: '#4e2a6b',
      motif: 'spooky',
      motifColors: ['#b98be0', '#e8792b', '#f3e7ce'],
    },
    wristRest: '#4e2a6b',
    kbPreview: ['#3a2550', '#2c2733', '#e8792b', '#8fd14a'],
    mousePreview: ['#f08a2e', '#2b1a10', '#a8e05f', '#3a1e08'],
  },

  // 新春红包：米金白主键 + 正红修饰 + 金色强调，配红包鼠标与红金云纹桌垫
  cny: {
    id: 'cny',
    nameKey: 'menu.skin_cny',
    descKey: 'menu.skin_desc_cny',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#f7ead6',
      capSide: '#e0cfae',
      capInk: '#7a2a20',
      modTop: '#c8342a',
      modSide: '#94241d',
      orangeTop: '#d9a13c',
      orangeSide: '#a97a24',
      plate: '#c9b48a',
      shell: '#b03a2e',
      shellEdge: '#6b1f18',
      underShadow: '#3a1410',
      side3d: '#e0cfae',
      base3d: '#b03a2e',
      bezel3d: '#d24a3c',
      plate3d: '#c9b48a',
    },
    mouse: {
      base: '#94241d',
      palmTop: '#cf3a2e',
      palmBottom: '#a92a20',
      button: '#f2d488',
      seam: 'rgba(107, 31, 24, 0.62)',
      seamStrong: 'rgba(107, 31, 24, 0.72)',
      wheelHousing: '#6b1f18',
      wheel: '#e8b45c',
      outline: '#6b1f18',
      legend: 'rgba(242, 212, 136, 0.9)',
      trim: '#e8b45c',
      trim2: '#f7ead6',
    },
    mouseShape: 'hongbao',
    mat: {
      base: '#c22f26',
      edge: '#8f2a23',
      motif: 'clouds',
      motifColors: ['#e8b45c', '#f2d488', '#f7ead6'],
    },
    wristRest: '#d9a13c',
    kbPreview: ['#b03a2e', '#f7ead6', '#d9a13c', '#6b1f18'],
    mousePreview: ['#cf3a2e', '#f2d488', '#e8b45c', '#6b1f18'],
  },

  // GMK Olivia：奶油白主键 + 灰粉修饰 + 深灰强调，经典椭圆鼠标 + 樱花瓣桌垫
  olivia: {
    id: 'olivia',
    nameKey: 'menu.skin_olivia',
    descKey: 'menu.skin_desc_olivia',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#e1dbd1',
      capSide: '#b9b0a2',
      capInk: '#7d6e6a',
      modTop: '#e3a6a1',
      modSide: '#c48580',
      orangeTop: '#393b3b',
      orangeSide: '#222424',
      plate: '#c9c1b4',
      shell: '#d8d2c8',
      shellEdge: '#8f8578',
      underShadow: '#4a4440',
      side3d: '#b9b0a2',
      base3d: '#cfc8bc',
      bezel3d: '#e5dfd4',
      plate3d: '#c9c1b4',
    },
    mouse: {
      base: '#c4bbae',
      palmTop: '#f2ece2',
      palmBottom: '#e4dbcf',
      button: '#faf5ec',
      seam: 'rgba(143, 133, 120, 0.56)',
      seamStrong: 'rgba(143, 133, 120, 0.66)',
      wheelHousing: '#8f8578',
      wheel: '#e3a6a1',
      outline: '#8f8578',
      legend: 'rgba(125, 110, 106, 0.72)',
    },
    mouseShape: 'oval',
    mat: {
      base: '#efe9df',
      edge: '#d9cfc2',
      motif: 'petals',
      motifColors: ['#e3a6a1', '#f0c6c2', '#cb3d6e'],
    },
    wristRest: '#e3a6a1',
    kbPreview: ['#d8d2c8', '#e1dbd1', '#e3a6a1', '#8f8578'],
    mousePreview: ['#f2ece2', '#faf5ec', '#e3a6a1', '#8f8578'],
  },

  // GMK Striker：暖白主键 + 武士蓝修饰 + 靛青强调，篮球鼠标 + 蓝色六边形桌垫 + 分体键盘
  striker: {
    id: 'striker',
    nameKey: 'menu.skin_striker',
    descKey: 'menu.skin_desc_striker',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#f7f2ea',
      capSide: '#cfc8ba',
      capInk: '#39393b',
      modTop: '#1f4e8c',
      modSide: '#153866',
      orangeTop: '#1a2f5e',
      orangeSide: '#12203f',
      plate: '#8fa3bd',
      shell: '#dcd8cc',
      shellEdge: '#8a867a',
      underShadow: '#39393b',
      side3d: '#cfc8ba',
      base3d: '#d3cfc3',
      bezel3d: '#e9e5da',
      plate3d: '#8fa3bd',
    },
    mouse: {
      base: '#153866',
      palmTop: '#e8862c',
      palmBottom: '#c96a1a',
      button: '#f2d488',
      seam: 'rgba(43, 36, 31, 0.7)',
      seamStrong: 'rgba(43, 36, 31, 0.8)',
      wheelHousing: '#153866',
      wheel: '#f2efe8',
      outline: '#5a3a1a',
      legend: 'rgba(247, 242, 234, 0.85)',
      trim: '#2b241f',
      trim2: '#1f4e8c',
    },
    mouseShape: 'basketball',
    mat: {
      base: '#f2efe8',
      edge: '#1f4e8c',
      motif: 'hex',
      motifColors: ['#1f4e8c', '#4a76ad', '#9db8d6'],
    },
    split: { cableColor: '#1f4e8c' },
    wristRest: '#1f4e8c',
    kbPreview: ['#dcd8cc', '#f7f2ea', '#1f4e8c', '#12203f'],
    mousePreview: ['#e8862c', '#2b241f', '#1f4e8c', '#f2efe8'],
  },

  // GMK 9009：米白主键 + 米灰修饰 + 珊瑚粉强调，复古滚球鼠标 + 双色圆点桌垫
  retro: {
    id: 'retro',
    nameKey: 'menu.skin_retro',
    descKey: 'menu.skin_desc_retro',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#d8d2c3',
      capSide: '#a29a88',
      capInk: '#4a463c',
      modTop: '#aca693',
      modSide: '#847e6d',
      orangeTop: '#c87e74',
      orangeSide: '#9a5a52',
      plate: '#c4bca9',
      shell: '#cfc8b8',
      shellEdge: '#7d7666',
      underShadow: '#3c392f',
      side3d: '#a29a88',
      base3d: '#bfb8a6',
      bezel3d: '#ddd6c5',
      plate3d: '#c4bca9',
    },
    mouse: {
      base: '#a29a88',
      palmTop: '#e5dfcf',
      palmBottom: '#d3ccba',
      button: '#eee8d8',
      seam: 'rgba(74, 70, 60, 0.55)',
      seamStrong: 'rgba(74, 70, 60, 0.65)',
      wheelHousing: '#847e6d',
      wheel: '#c87e74',
      outline: '#5a5546',
      legend: 'rgba(74, 70, 60, 0.72)',
      trim: '#b8452e',
      trim2: '#eee8d8',
    },
    mouseShape: 'retroball',
    mat: {
      base: '#e9e2d2',
      edge: '#aca693',
      motif: 'dots',
      motifColors: ['#c87e74', '#768e72', '#aca693'],
    },
    wristRest: '#aca693',
    kbPreview: ['#cfc8b8', '#d8d2c3', '#c87e74', '#7d7666'],
    mousePreview: ['#e5dfcf', '#eee8d8', '#b8452e', '#5a5546'],
  },

  // GMK Bento：暖奶白主键（橙字）+ 蓝绿修饰 + 红色强调，三角饭团鼠标 + 便当格纹桌垫
  bento: {
    id: 'bento',
    nameKey: 'menu.skin_bento',
    descKey: 'menu.skin_desc_bento',
    keyboard: {
      pressedInk: '#fff8ef',
      capTop: '#eee2d0',
      capSide: '#c2b49c',
      capInk: '#e0862c',
      modTop: '#2a6e6e',
      modSide: '#1c4f4f',
      orangeTop: '#d0453a',
      orangeSide: '#9a2f27',
      plate: '#7fa89c',
      shell: '#e6d9c4',
      shellEdge: '#8a7a5e',
      underShadow: '#3a3226',
      side3d: '#c2b49c',
      base3d: '#dfd2bc',
      bezel3d: '#f0e5d2',
      plate3d: '#7fa89c',
    },
    mouse: {
      base: '#c2b49c',
      palmTop: '#fbf7ee',
      palmBottom: '#f0e8d8',
      button: '#fbf7ee',
      seam: 'rgba(43, 43, 40, 0.45)',
      seamStrong: 'rgba(43, 43, 40, 0.6)',
      wheelHousing: '#2a6e6e',
      wheel: '#e0862c',
      outline: '#4a463c',
      legend: 'rgba(43, 43, 40, 0.72)',
      trim: '#2b2b28',
      trim2: '#e0862c',
    },
    mouseShape: 'onigiri',
    mat: {
      base: '#f5efe2',
      edge: '#2a6e6e',
      motif: 'bento',
      motifColors: ['#2a6e6e', '#d0453a', '#e0862c'],
    },
    wristRest: '#2a6e6e',
    kbPreview: ['#e6d9c4', '#eee2d0', '#2a6e6e', '#d0453a'],
    mousePreview: ['#fbf7ee', '#2b2b28', '#e0862c', '#4a463c'],
  },

  // GMK Analog Dreams：奶白主键（紫字）+ 粉青修饰 + 粉红强调，卡带鼠标 + 蒸汽波渐变桌垫 + 分体键盘
  analog: {
    id: 'analog',
    nameKey: 'menu.skin_analog',
    descKey: 'menu.skin_desc_analog',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#d8d2c3',
      capSide: '#a8a294',
      capInk: '#5d437e',
      modTop: '#7ac0c8',
      modSide: '#5a9ba2',
      orangeTop: '#e58aa0',
      orangeSide: '#b56478',
      plate: '#d3b8c2',
      shell: '#d8d0e0',
      shellEdge: '#7a6a8a',
      underShadow: '#2e2438',
      side3d: '#a8a294',
      base3d: '#c5bccb',
      bezel3d: '#e2dae6',
      plate3d: '#d3b8c2',
    },
    mouse: {
      base: '#a8a294',
      palmTop: '#e3dccc',
      palmBottom: '#cfc6b6',
      button: '#efe9da',
      seam: 'rgba(93, 67, 126, 0.55)',
      seamStrong: 'rgba(93, 67, 126, 0.65)',
      wheelHousing: '#5d437e',
      wheel: '#e58aa0',
      outline: '#4a3a58',
      legend: 'rgba(93, 67, 126, 0.75)',
      trim: '#e58aa0',
      trim2: '#5d437e',
    },
    mouseShape: 'cassette',
    mat: {
      base: '#7ac0c8',
      baseGradient: ['#7ac0c8', '#e58aa0'],
      edge: '#5d437e',
      motif: 'grid',
      motifColors: ['#5d437e', '#e58aa0', 'rgba(255, 255, 255, 0.75)'],
    },
    split: { cableColor: '#5d437e' },
    wristRest: null,
    kbPreview: ['#d8d0e0', '#d8d2c3', '#7ac0c8', '#e58aa0'],
    mousePreview: ['#e3dccc', '#efe9da', '#e58aa0', '#5d437e'],
  },

  // 深海夜航 Abyssal Night：深海军蓝底座 + 月白键帽 + 荧光青修饰，星空鲸鱼桌垫 + 圆润深蓝鼠标
  abyss: {
    id: 'abyss',
    nameKey: 'menu.skin_abyss',
    descKey: 'menu.skin_desc_abyss',
    keyboard: {
      pressedInk: '#0a1420',
      capTop: '#f2f0e6',
      capSide: '#c9c6b6',
      capInk: '#123049',
      modTop: '#37f5d8',
      modSide: '#1fb9a2',
      orangeTop: '#37f5d8',
      orangeSide: '#1fb9a2',
      plate: '#132c44',
      shell: '#0b1d33',
      shellEdge: '#1e3c5c',
      underShadow: '#040d18',
      side3d: '#c9c6b6',
      base3d: '#0e2338',
      bezel3d: '#173152',
      plate3d: '#132c44',
    },
    mouse: {
      base: '#1e3c5c',
      palmTop: '#17304b',
      palmBottom: '#0e2338',
      button: '#1c3a58',
      seam: 'rgba(55, 245, 216, 0.40)',
      seamStrong: 'rgba(55, 245, 216, 0.55)',
      wheelHousing: '#37f5d8',
      wheel: '#f2f0e6',
      outline: '#04121f',
      legend: 'rgba(55, 245, 216, 0.75)',
      trim: '#37f5d8',
      trim2: '#f2f0e6',
    },
    mouseShape: 'oval',
    mat: {
      base: '#0b1d33',
      baseGradient: ['#0e2340', '#081527'],
      edge: '#1e3c5c',
      motif: 'deepsea',
      motifColors: ['#37f5d8', '#f2f0e6', 'rgba(55, 245, 216, 0.35)'],
    },
    wristRest: '#122a45',
    kbPreview: ['#0b1d33', '#f2f0e6', '#37f5d8', '#1e3c5c'],
    mousePreview: ['#17304b', '#1c3a58', '#37f5d8', '#f2f0e6'],
  },

  // 葡萄苏打 Grape Soda：葡萄紫底座 + 气泡白键帽 + 薰衣草修饰，气泡桌垫 + 圆润紫色鼠标
  grape: {
    id: 'grape',
    nameKey: 'menu.skin_grape',
    descKey: 'menu.skin_desc_grape',
    keyboard: {
      pressedInk: '#2a1140',
      capTop: '#f6f2ff',
      capSide: '#d5caea',
      capInk: '#5b2a86',
      modTop: '#c9a6f2',
      modSide: '#a37fd0',
      orangeTop: '#ff9ecb',
      orangeSide: '#d573a6',
      plate: '#3b1a5c',
      shell: '#5b2a86',
      shellEdge: '#7c48b4',
      underShadow: '#1c0a2e',
      side3d: '#d5caea',
      base3d: '#4b2169',
      bezel3d: '#6a3a97',
      plate3d: '#3b1a5c',
    },
    mouse: {
      base: '#a37fd0',
      palmTop: '#6a3fa0',
      palmBottom: '#4b2169',
      button: '#7c48b4',
      seam: 'rgba(246, 242, 255, 0.45)',
      seamStrong: 'rgba(246, 242, 255, 0.62)',
      wheelHousing: '#f6f2ff',
      wheel: '#c9a6f2',
      outline: '#1c0a2e',
      legend: 'rgba(246, 242, 255, 0.78)',
      trim: '#c9a6f2',
      trim2: '#f6f2ff',
    },
    mouseShape: 'oval',
    mat: {
      base: '#5b2a86',
      baseGradient: ['#6a3fa0', '#3b1a5c'],
      edge: '#8a5cb8',
      motif: 'grape',
      motifColors: ['#c9a6f2', '#f6f2ff', 'rgba(201, 166, 242, 0.4)'],
    },
    wristRest: '#4b2169',
    kbPreview: ['#5b2a86', '#f6f2ff', '#c9a6f2', '#ff9ecb'],
    mousePreview: ['#6a3fa0', '#7c48b4', '#c9a6f2', '#f6f2ff'],
  },
};

export function isDeskSkinId(raw: string | undefined | null): raw is DeskSkinId {
  const id = raw ?? '';
  if (!id) return false;
  if ((DESK_SKIN_ORDER as readonly string[]).includes(id)) return true;
  return Object.prototype.hasOwnProperty.call(deskSkins, id);
}

export function normalizeDeskSkinId(raw: string | undefined | null): DeskSkinId {
  return isDeskSkinId(raw) ? (raw as DeskSkinId) : 'classic';
}

/** 工坊自捏键鼠：把一套配色注册成运行时皮肤，2D/3D 引擎和普通皮肤走同一条解析路径。 */
export function registerDeskSkin(skin: DeskSkin): void {
  deskSkins[skin.id] = skin;
}

export function unregisterDeskSkin(id: string): void {
  if ((DESK_SKIN_ORDER as readonly string[]).includes(id)) return;
  delete deskSkins[id];
}

/**
 * 键盘皮肤色板解析。
 * - classic：完整回退既有逻辑（mac → macbookFinish 黑/白；非 mac → 原固定灰白配色）。
 * - 主题皮肤：单套色板通吃 mac / 非 mac 布局（white 参数仅 classic 使用）。
 */
export function resolveKeyboardPalette(skinId: string, isMac: boolean, white: boolean): DeskKeyboardPalette {
  if (normalizeDeskSkinId(skinId) === 'classic') {
    if (!isMac) return CLASSIC_KB_GENERIC;
    return white ? CLASSIC_KB_WHITE : CLASSIC_KB_MAC;
  }
  return deskSkins[normalizeDeskSkinId(skinId)].keyboard;
}

export function resolveMousePalette(skinId: string): DeskMousePalette {
  return deskSkins[normalizeDeskSkinId(skinId)].mouse;
}

/** 整套皮肤数据解析（含鼠标造型/桌垫/分体/腕托），未知 id 回退 classic。 */
export function resolveDeskSkin(skinId: string): DeskSkin {
  return deskSkins[normalizeDeskSkinId(skinId)];
}
