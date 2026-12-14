import type { DeskSkinId } from './deskSkins';

/** 菜单套装在穿上前保存的用户原搭配；两个窗口共用同一份 localStorage。 */
export const SKIN_SET_BASE_STORAGE_KEY = 'keyshiba_skinset_base_v1';

/** 菜单皮肤/套装 UI 移除后不再使用的旧 localStorage key（折叠状态、显隐开关）。 */
const LEGACY_SKIN_STORAGE_KEYS = [
  SKIN_SET_BASE_STORAGE_KEY,
  'keyshiba_skins_collapsed_v1',
  'keyshiba_show_menu_skins_v1',
];

/** 清掉旧版本菜单皮肤 UI 留下的 localStorage 残留（幂等，两个窗口启动时各调一次）。 */
export function purgeLegacySkinStorage(): void {
  if (typeof window === 'undefined') return;
  for (const key of LEGACY_SKIN_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // localStorage 不可用时没有残留可清。
    }
  }
}

/** 导入宠物会退出套装态，两个窗口都要清掉这份快照，避免下次脱套装还原旧搭配。 */
export function clearSkinSetBaseLook(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SKIN_SET_BASE_STORAGE_KEY);
  } catch {
    // localStorage 不可用时没有快照可清。
  }
}

/**
 * 套装·宠物装扮注册表：菜单「套装」折叠区的唯一数据源。
 *
 * 每款套装一键写入 keyboardSkin / mouseSkin / charm / collarColor / petOutfit；
 * 装扮五件（帽子、外套、耳麦、斜挎包、尾巴装饰灯）按主题调色板参数化渲染，
 * 2D 与 3D 引擎共用同一份定义。圣诞套装沿用现有挂饰+围巾渲染（outfit 为 null）。
 */

export type PetOutfitId =
  | 'none'
  | 'classic'
  | 'christmas'
  | 'halloween'
  | 'cny'
  | 'olivia'
  | 'striker'
  | 'retro'
  | 'bento'
  | 'analog'
  | 'abyss'
  | 'grape';

export type PetOutfitHatStyle = 'beanie' | 'sailor' | 'beret' | 'witch';

export interface PetOutfitHat {
  style: PetOutfitHatStyle;
  main: string;
  accent: string;
}

export interface PetOutfitJacket {
  main: string;
  trim: string;
}

export interface PetOutfitEarMuffs {
  shell: string;
  cushion: string;
}

export interface PetOutfitBag {
  body: string;
  strap: string;
  accent: string;
}

export interface PetOutfitTailLight {
  glow: string;
  shell: string;
}

export interface PetOutfitDef {
  hat?: PetOutfitHat;
  jacket?: PetOutfitJacket;
  earMuffs?: PetOutfitEarMuffs;
  bag?: PetOutfitBag;
  tailLight?: PetOutfitTailLight;
}

export interface SkinSetCollar {
  collar?: 'none' | 'red' | 'blue' | 'pink' | 'green' | 'christmas';
}

export interface SkinSetDef extends SkinSetCollar {
  /** 与 petOutfit 设置值同名的套装 id（'none' 除外）。 */
  id: Exclude<PetOutfitId, 'none'>;
  nameKey: string;
  descKey: string;
  keyboardSkin: DeskSkinId;
  mouseSkin: DeskSkinId;
  /** 沿用现有挂饰皮肤的套装（圣诞）填写；其余套装由 outfit 提供装扮。 */
  charm?: string;
  outfit: PetOutfitDef | null;
  /** 季节图鉴元数据：仅用于展示与点亮判断，不进入设置白名单。 */
  season?: 'spring' | 'summer' | 'autumn' | 'winter' | 'festival';
  festival?: 'christmas' | 'halloween' | 'cny';
  memoryKey?: string;
}

const OUTFIT_NONE: PetOutfitDef | null = null;

/** 11 款套装：8 款现有键鼠皮肤升级 + 3 款全新主题（深海夜航 / 葡萄苏打 / 南瓜之夜）。 */
export const SKIN_SETS: SkinSetDef[] = [  {
    id: 'classic',
    season: 'spring',
    memoryKey: 'memory.classic',
    nameKey: 'menu.skin_classic',
    descKey: 'menu.skin_desc_classic',
    keyboardSkin: 'classic',
    mouseSkin: 'classic',
    collar: 'none',
    outfit: {
      hat: { style: 'beanie', main: '#828a9c', accent: '#f2f0e6' },
      jacket: { main: '#9aa0b4', trim: '#f2f0e6' },
      earMuffs: { shell: '#828a9c', cushion: '#f2f0e6' },
      bag: { body: '#565b68', strap: '#828a9c', accent: '#f2f0e6' },
      tailLight: { glow: '#fff3c9', shell: '#828a9c' },
    },
  },
  {
    id: 'christmas',
    season: 'festival',
    festival: 'christmas',
    memoryKey: 'memory.christmas',
    nameKey: 'menu.christmas_set',
    descKey: 'menu.christmas_set_desc',
    keyboardSkin: 'christmas',
    mouseSkin: 'christmas',
    charm: 'plush-cat-christmas',
    collar: 'christmas',
    outfit: OUTFIT_NONE,
  },
  {
    id: 'halloween',
    season: 'festival',
    festival: 'halloween',
    memoryKey: 'memory.halloween',
    nameKey: 'menu.skin_halloween',
    descKey: 'menu.skin_desc_halloween',
    keyboardSkin: 'halloween',
    mouseSkin: 'halloween',
    collar: 'none',
    outfit: {
      hat: { style: 'witch', main: '#4e2a6b', accent: '#e8792b' },
      jacket: { main: '#e8792b', trim: '#2c2733' },
      earMuffs: { shell: '#4e2a6b', cushion: '#e8792b' },
      bag: { body: '#2c2733', strap: '#e8792b', accent: '#a8e05f' },
      tailLight: { glow: '#a8e05f', shell: '#2c2733' },
    },
  },
  {
    id: 'cny',
    season: 'festival',
    festival: 'cny',
    memoryKey: 'memory.cny',
    nameKey: 'menu.skin_cny',
    descKey: 'menu.skin_desc_cny',
    keyboardSkin: 'cny',
    mouseSkin: 'cny',
    collar: 'red',
    outfit: {
      hat: { style: 'beanie', main: '#c93840', accent: '#f5c542' },
      jacket: { main: '#c93840', trim: '#f5c542' },
      earMuffs: { shell: '#c93840', cushion: '#f7d7cb' },
      bag: { body: '#a3262d', strap: '#c93840', accent: '#f5c542' },
      tailLight: { glow: '#ffd34d', shell: '#a3262d' },
    },
  },
  {
    id: 'olivia',
    season: 'spring',
    memoryKey: 'memory.olivia',
    nameKey: 'menu.skin_olivia',
    descKey: 'menu.skin_desc_olivia',
    keyboardSkin: 'olivia',
    mouseSkin: 'olivia',
    collar: 'pink',
    outfit: {
      hat: { style: 'beret', main: '#f2a7b3', accent: '#fff4ec' },
      jacket: { main: '#f2a7b3', trim: '#fff4ec' },
      earMuffs: { shell: '#f2a7b3', cushion: '#fce9e6' },
      bag: { body: '#e58aa0', strap: '#f2a7b3', accent: '#fff4ec' },
      tailLight: { glow: '#ffd9e2', shell: '#e58aa0' },
    },
  },
  {
    id: 'striker',
    season: 'summer',
    memoryKey: 'memory.striker',
    nameKey: 'menu.skin_striker',
    descKey: 'menu.skin_desc_striker',
    keyboardSkin: 'striker',
    mouseSkin: 'striker',
    collar: 'blue',
    outfit: {
      hat: { style: 'sailor', main: '#2c3e66', accent: '#37f5d8' },
      jacket: { main: '#2c3e66', trim: '#37f5d8' },
      earMuffs: { shell: '#2c3e66', cushion: '#8fd8ff' },
      bag: { body: '#22304e', strap: '#2c3e66', accent: '#37f5d8' },
      tailLight: { glow: '#37f5d8', shell: '#2c3e66' },
    },
  },
  {
    id: 'retro',
    season: 'autumn',
    memoryKey: 'memory.retro',
    nameKey: 'menu.skin_retro',
    descKey: 'menu.skin_desc_retro',
    keyboardSkin: 'retro',
    mouseSkin: 'retro',
    collar: 'green',
    outfit: {
      hat: { style: 'beanie', main: '#d9a441', accent: '#6e4a2a' },
      jacket: { main: '#d9a441', trim: '#6e4a2a' },
      earMuffs: { shell: '#d9a441', cushion: '#f2e3c4' },
      bag: { body: '#6e4a2a', strap: '#d9a441', accent: '#f2e3c4' },
      tailLight: { glow: '#ffb45e', shell: '#6e4a2a' },
    },
  },
  {
    id: 'bento',
    season: 'autumn',
    memoryKey: 'memory.bento',
    nameKey: 'menu.skin_bento',
    descKey: 'menu.skin_desc_bento',
    keyboardSkin: 'bento',
    mouseSkin: 'bento',
    collar: 'green',
    outfit: {
      hat: { style: 'beanie', main: '#2a6e6e', accent: '#f5efe2' },
      jacket: { main: '#2a6e6e', trim: '#f5efe2' },
      earMuffs: { shell: '#2a6e6e', cushion: '#d7efe2' },
      bag: { body: '#1e5252', strap: '#2a6e6e', accent: '#f5efe2' },
      tailLight: { glow: '#7ee0c0', shell: '#2a6e6e' },
    },
  },
  {
    id: 'analog',
    season: 'summer',
    memoryKey: 'memory.analog',
    nameKey: 'menu.skin_analog',
    descKey: 'menu.skin_desc_analog',
    keyboardSkin: 'analog',
    mouseSkin: 'analog',
    collar: 'pink',
    outfit: {
      hat: { style: 'beret', main: '#7ac0c8', accent: '#ffe3ea' },
      jacket: { main: '#7ac0c8', trim: '#ffe3ea' },
      earMuffs: { shell: '#7ac0c8', cushion: '#ffdfe8' },
      bag: { body: '#e58aa0', strap: '#7ac0c8', accent: '#ffe3ea' },
      tailLight: { glow: '#ffd1dc', shell: '#7ac0c8' },
    },
  },
  {
    id: 'abyss',
    season: 'winter',
    memoryKey: 'memory.abyss',
    nameKey: 'menu.skin_abyss',
    descKey: 'menu.skin_desc_abyss',
    keyboardSkin: 'abyss',
    mouseSkin: 'abyss',
    collar: 'blue',
    outfit: {
      hat: { style: 'sailor', main: '#0b1d33', accent: '#37f5d8' },
      jacket: { main: '#10294d', trim: '#37f5d8' },
      earMuffs: { shell: '#0b1d33', cushion: '#37f5d8' },
      bag: { body: '#3d2b1f', strap: '#122a45', accent: '#37f5d8' },
      tailLight: { glow: '#37f5d8', shell: '#103a4a' },
    },
  },
  {
    id: 'grape',
    season: 'winter',
    memoryKey: 'memory.grape',
    nameKey: 'menu.skin_grape',
    descKey: 'menu.skin_desc_grape',
    keyboardSkin: 'grape',
    mouseSkin: 'grape',
    collar: 'none',
    outfit: {
      hat: { style: 'beret', main: '#c9a6f2', accent: '#5b2a86' },
      jacket: { main: '#5b2a86', trim: '#c9a6f2' },
      earMuffs: { shell: '#5b2a86', cushion: '#e6d9ff' },
      bag: { body: '#6a3fa0', strap: '#5b2a86', accent: '#cfd6e4' },
      tailLight: { glow: '#c9a6f2', shell: '#5b2a86' },
    },
  },
];

/** 是否为菜单套装使用的键鼠皮肤。 */
export function isSkinSetDeskSkinId(id: string | undefined | null): boolean {
  const clean = (id ?? '').trim();
  if (!clean) return false;
  return SKIN_SETS.some((set) => set.keyboardSkin === clean || set.mouseSkin === clean);
}

/**
 * 非原版宠物（工坊上桌 / .kspet 导入）的外观补丁：
 * 保留它自己的键鼠配色（工坊里选的效果、随包配色都算），只清掉套装装扮。
 */
export function nonOriginalPetLookPatch(deskSkinId?: string | null) {
  clearSkinSetBaseLook();
  const safeSkin = deskSkinId?.trim() || 'classic';
  return {
    keyboardSkin: safeSkin,
    mouseSkin: safeSkin,
    charm: 'none' as const,
    collarColor: 'none' as const,
    petOutfit: 'none' as const,
  };
}

/** 设置白名单：非法值归为 'none'。 */
export function normalizePetOutfit(raw: string | undefined | null): PetOutfitId {
  const v = (raw ?? '').trim();
  if (!v || v === 'none') return 'none';
  return (SKIN_SETS as { id: string }[]).some((s) => s.id === v)
    ? (v as PetOutfitId)
    : 'none';
}

export function getSkinSet(id: string): SkinSetDef | null {
  return SKIN_SETS.find((s) => s.id === id) ?? null;
}
