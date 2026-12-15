import { darkenHex, type CatSkinConfig } from '../catSkins.ts';
import { fallbackBreedKey, getCatBreed } from './catBreeds.ts';
import type { CatDetectResult } from './types.ts';

/**
 * 检测结果 → CatSkinConfig（纯函数，Node 可测）。
 *
 * 流程：品种底板（脸型/耳型/体型/花纹默认值）→ 叠加照片调色板颜色。
 * 毛色/瞳色由像素采样保证准确；品种置信度低时回落到「家猫短毛」底板。
 */

export interface SkinRoleOverride {
  /** 人工指定的主毛色（结果面板点色板设置）。 */
  fur?: string;
  /** 人工指定的次毛色。 */
  secondary?: string;
  /** 人工指定的瞳色。 */
  eye?: string;
}

export interface BuildSkinOptions {
  name?: string;
  roleOverride?: SkinRoleOverride;
  /** 人工改选的品种 key（结果面板点备选 chip）。 */
  breedKey?: string;
}

function normalizeHex(value: string | undefined | null): string | null {
  if (!value) return null;
  const m = /^#([0-9a-f]{6})$/i.exec(value.trim());
  return m ? `#${m[1].toLowerCase()}` : null;
}

export function buildSkinFromDetection(
  result: CatDetectResult,
  opts: BuildSkinOptions = {},
): CatSkinConfig {
  const BREED_UNCERTAIN_AT = 0.35;
  const uncertain = result.breed.top.confidence < BREED_UNCERTAIN_AT;
  const breedKey =
    opts.breedKey && /^[a-z0-9-]{1,40}$/.test(opts.breedKey)
      ? opts.breedKey
      : uncertain
        ? fallbackBreedKey()
        : result.breed.top.key;
  const breed = getCatBreed(breedKey);
  const override = opts.roleOverride ?? {};

  const fur = normalizeHex(override.fur) ?? normalizeHex(result.palette.fur) ?? breed.defaultFur;
  const secondary = normalizeHex(override.secondary) ?? normalizeHex(result.palette.secondary);
  const eye = normalizeHex(override.eye) ?? normalizeHex(result.palette.eye) ?? breed.defaultEye;

  const skin: CatSkinConfig = {
    id: 'custom-draft',
    name: (opts.name || '').trim() || '我的小猫',
    builtin: false,
    breed: breedKey,
    furColor: fur,
    eyeColorTop: eye,
    ...breed.base,
  };

  if (secondary) {
    skin.furSecondaryColor = secondary;
  } else {
    delete skin.furSecondaryColor;
  }

  // 花纹：优先模型判定，取不到用调色板启发式。
  const pattern = result.pattern ?? result.palette.heuristicPattern;
  skin.pattern = pattern;

  // 按花纹分配从调色板提取的角色色
  if (pattern === 'tabby') {
    skin.stripeColor = darkenHex(fur, 0.38);
    if (secondary) skin.maskColor = secondary;
  } else if (pattern === 'calico') {
    // 主色当底、白簇当胸腹、次色/重点色当斑块
    if (result.palette.white) skin.bellyBibColor = result.palette.white;
    const patch = secondary ?? result.palette.point;
    if (patch) skin.calicoPatchColor = patch;
  } else if (pattern === 'tuxedo' || pattern === 'bicolor') {
    if (result.palette.white) skin.bellyBibColor = result.palette.white;
    if (pattern === 'tuxedo') skin.pawColor = result.palette.white ?? '#faf9f5';
  } else if (pattern === 'siamese') {
    const pointColor = result.palette.point ?? darkenHex(fur, 0.45);
    skin.maskColor = pointColor;
    skin.earOuterColor = pointColor;
    skin.earTipColor = pointColor;
    skin.tailColor = pointColor;
    skin.tailTipColor = pointColor;
    skin.armColor = pointColor;
  } else if (secondary) {
    // solid 也带上次色，避免双色猫被拍成纯色
    skin.furSecondaryColor = secondary;
  }

  return skin;
}
