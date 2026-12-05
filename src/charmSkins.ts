/**
 * 皮肤 Tab「挂饰」分区：4 款挂饰配件（对应原先伙伴图鉴中挂饰的头饰/挂绳效果）。
 *
 * 选中后 main.ts 把对应皮肤的头饰与挂绳字段叠加到当前伙伴外观上，
 * 猫、狗等任意伙伴都可佩戴，角色本体与 settings.catBreed 保持不变。
 */

export interface CharmSkin {
  /** settings.charm 存储值（同时是 PLUSH_CHARM_CATS 中的皮肤 id，'none' 除外） */
  id: string;
  /** PLUSH_CHARM_CATS 中的 CatSkinConfig.id */
  skinId: string;
  /** i18n 键（breeds.<id>） */
  nameKey: string;
  emoji: string;
  /** 菜单缩略图配色：[头饰主色, 挂绳色, 点缀色] */
  preview: [string, string, string];
}

export const CHARM_ORDER: string[] = [
  'none',
  'plush-cat-unicorn',
  'plush-cat-pink',
  'plush-cat-frog',
  'plush-cat-toy',
  'plush-cat-christmas',
];

export const charmSkins: Record<string, CharmSkin> = {
  none: {
    id: 'none',
    skinId: '',
    nameKey: 'menu.charm_none',
    emoji: '∅',
    preview: ['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)'],
  },
  'plush-cat-unicorn': {
    id: 'plush-cat-unicorn',
    skinId: 'plush-cat-unicorn',
    nameKey: 'breeds.plush-cat-unicorn',
    emoji: '🦄',
    preview: ['#a7c7e7', '#7fa8d9', '#f7d774'],
  },
  'plush-cat-pink': {
    id: 'plush-cat-pink',
    skinId: 'plush-cat-pink',
    nameKey: 'breeds.plush-cat-pink',
    emoji: '🌸',
    preview: ['#f3b8c9', '#7fa8d9', '#f7d774'],
  },
  'plush-cat-frog': {
    id: 'plush-cat-frog',
    skinId: 'plush-cat-frog',
    nameKey: 'breeds.plush-cat-frog',
    emoji: '🐸',
    preview: ['#8fbf6a', '#7fae55', '#f5f2ea'],
  },
  'plush-cat-toy': {
    id: 'plush-cat-toy',
    skinId: 'plush-cat-toy',
    nameKey: 'breeds.plush-cat-toy',
    emoji: '🎩',
    preview: ['#8a5a3a', '#2c2f36', '#f5f2ea'],
  },
  'plush-cat-christmas': {
    id: 'plush-cat-christmas',
    skinId: 'plush-cat-christmas',
    nameKey: 'breeds.plush-cat-christmas',
    emoji: '🎄',
    preview: ['#c43b31', '#2f6b4f', '#e8b45c'],
  },
};

/** 旧版「颜色挂饰」配置平滑迁移到对应的毛绒挂饰皮肤（目标已下架的旧值归入 none）。 */
const LEGACY_ALIASES: Record<string, string> = {
  sky: 'plush-cat-unicorn',
  ink: 'plush-cat-toy',
  forest: 'plush-cat-frog',
  blossom: 'plush-cat-pink',
};

export function normalizeCharmId(raw: string | undefined | null): string {
  const id = (raw ?? '').trim().toLowerCase();
  if (id in charmSkins) return id;
  if (id in LEGACY_ALIASES) return LEGACY_ALIASES[id];
  return 'none';
}

export function resolveCharm(raw: string | undefined | null): CharmSkin {
  return charmSkins[normalizeCharmId(raw)];
}

