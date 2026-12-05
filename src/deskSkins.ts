/**
 * 键盘 / 鼠标皮肤目录（皮肤 Tab 数据源）。
 *
 * - `classic` 完整复刻改动前的绘制配色（macbook 黑/白 finish + 非 mac 灰白键帽 + 白色椭圆鼠标），
 *   `resolveKeyboardPalette(skinId, isMac, white)` 在 classic 时回退 `macbookFinish.ts` 的现有逻辑。
 * - 主题皮肤（圣诞 / 魔幻 / 樱花 / 海洋）单套色板同时适用于 mac 与非 mac 键盘布局，
 *   以及 2D（catEngine）与 3D（catEngine3d + keyboard3d）两条渲染路径。
 * - 按键按压高亮与鼠标按压色仍取角色 accent（getMouseButtonColors / drawSingleKey 既有行为），不随皮肤变化。
 */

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
}

export interface DeskSkin {
  id: string;
  /** i18n key，如 menu.skin_christmas */
  nameKey: string;
  keyboard: DeskKeyboardPalette;
  mouse: DeskMousePalette;
  /** 菜单卡片预览色板（键盘网格 / 鼠标网格各一份） */
  kbPreview: string[];
  mousePreview: string[];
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

export const DESK_SKIN_ORDER = ['classic', 'christmas', 'magic', 'sakura', 'ocean'] as const;
export type DeskSkinId = (typeof DESK_SKIN_ORDER)[number];

export const deskSkins: Record<DeskSkinId, DeskSkin> = {
  classic: {
    id: 'classic',
    nameKey: 'menu.skin_classic',
    keyboard: CLASSIC_KB_MAC, // 占位；classic 走 resolveKeyboardPalette 分支，不会直接读本条
    mouse: CLASSIC_MOUSE,
    kbPreview: ['#27282c', '#f8f8f5', '#d4d6d1', '#24262c'],
    mousePreview: ['#ecece7', '#fafaf7', '#6b6f78', '#2b2d34'],
  },
  christmas: {
    id: 'christmas',
    nameKey: 'menu.skin_christmas',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#f7f9f4',
      capSide: '#cfd8cb',
      capInk: '#1e3a2a',
      modTop: '#e8f0e6',
      modSide: '#b9c9b9',
      orangeTop: '#e05a4e',
      orangeSide: '#a83a32',
      plate: '#3a6b4d',
      shell: '#2f5c42',
      shellEdge: '#143424',
      underShadow: '#0d2418',
      side3d: '#cfd8cb',
      base3d: '#2f5c42',
      bezel3d: '#143424',
      plate3d: '#3a6b4d',
    },
    mouse: {
      base: '#c2988f',
      palmTop: '#e05248',
      palmBottom: '#c74036',
      button: '#f6efe2',
      seam: 'rgba(70, 20, 16, 0.60)',
      seamStrong: 'rgba(70, 20, 16, 0.72)',
      wheelHousing: '#5a1a14',
      wheel: '#c9b48a',
      outline: '#6b241d',
      legend: 'rgba(90, 40, 34, 0.68)',
    },
    kbPreview: ['#2f5c42', '#f7f9f4', '#e05a4e', '#143424'],
    mousePreview: ['#e05248', '#f6efe2', '#c9b48a', '#6b241d'],
  },
  magic: {
    id: 'magic',
    nameKey: 'menu.skin_magic',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#e8e2ff',
      capSide: '#b7a8e8',
      capInk: '#33235e',
      modTop: '#d5c8f5',
      modSide: '#a394d6',
      orangeTop: '#f2b64e',
      orangeSide: '#c98f2e',
      plate: '#4a3a78',
      shell: '#2c2150',
      shellEdge: '#0f0a22',
      underShadow: '#0a0718',
      side3d: '#b7a8e8',
      base3d: '#2c2150',
      bezel3d: '#0f0a22',
      plate3d: '#4a3a78',
    },
    mouse: {
      base: '#9a8cc4',
      palmTop: '#8f7ae0',
      palmBottom: '#7a63cc',
      button: '#f0eaff',
      seam: 'rgba(40, 25, 80, 0.60)',
      seamStrong: 'rgba(40, 25, 80, 0.72)',
      wheelHousing: '#2c2050',
      wheel: '#f2c14e',
      outline: '#2c2050',
      legend: 'rgba(240, 235, 255, 0.80)',
    },
    kbPreview: ['#2c2150', '#e8e2ff', '#f2b64e', '#0f0a22'],
    mousePreview: ['#8f7ae0', '#f0eaff', '#f2c14e', '#2c2050'],
  },
  sakura: {
    id: 'sakura',
    nameKey: 'menu.skin_sakura',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#fff8fa',
      capSide: '#f2cdd8',
      capInk: '#8a4a5e',
      modTop: '#fbe9ee',
      modSide: '#e5bcc9',
      orangeTop: '#f2a2b4',
      orangeSide: '#c9768c',
      plate: '#e8b7c4',
      shell: '#f3d7de',
      shellEdge: '#c98ea0',
      underShadow: '#8a5a68',
      side3d: '#f2cdd8',
      base3d: '#f3d7de',
      bezel3d: '#c98ea0',
      plate3d: '#e8b7c4',
    },
    mouse: {
      base: '#e8bfc9',
      palmTop: '#fbe4ea',
      palmBottom: '#f6cdd8',
      button: '#fffafb',
      seam: 'rgba(160, 90, 110, 0.55)',
      seamStrong: 'rgba(160, 90, 110, 0.68)',
      wheelHousing: '#a8607a',
      wheel: '#f2a2b4',
      outline: '#a8607a',
      legend: 'rgba(150, 70, 90, 0.72)',
    },
    kbPreview: ['#f3d7de', '#fff8fa', '#f2a2b4', '#c98ea0'],
    mousePreview: ['#fbe4ea', '#fffafb', '#f2a2b4', '#a8607a'],
  },
  ocean: {
    id: 'ocean',
    nameKey: 'menu.skin_ocean',
    keyboard: {
      pressedInk: '#111214',
      capTop: '#eef7fa',
      capSide: '#b9d9e4',
      capInk: '#164a5e',
      modTop: '#d8ecf3',
      modSide: '#9cc3d2',
      orangeTop: '#f2b64e',
      orangeSide: '#c98f2e',
      plate: '#2e7a96',
      shell: '#1e5a74',
      shellEdge: '#0e3040',
      underShadow: '#0a2230',
      side3d: '#b9d9e4',
      base3d: '#1e5a74',
      bezel3d: '#0e3040',
      plate3d: '#2e7a96',
    },
    mouse: {
      base: '#6aa8c0',
      palmTop: '#3e94b8',
      palmBottom: '#2e7a96',
      button: '#eaf6fa',
      seam: 'rgba(10, 50, 70, 0.60)',
      seamStrong: 'rgba(10, 50, 70, 0.72)',
      wheelHousing: '#0e3040',
      wheel: '#7fe0d4',
      outline: '#0e3040',
      legend: 'rgba(240, 250, 253, 0.80)',
    },
    kbPreview: ['#1e5a74', '#eef7fa', '#7fe0d4', '#0e3040'],
    mousePreview: ['#3e94b8', '#eaf6fa', '#7fe0d4', '#0e3040'],
  },
};

export function normalizeDeskSkinId(raw: string | undefined | null): DeskSkinId {
  return (DESK_SKIN_ORDER as readonly string[]).includes(raw ?? '') ? (raw as DeskSkinId) : 'classic';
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
