import type { CatSkinConfig } from '../catSkins';

/**
 * 品种底板表：猫照识别把照片归到其中一个品种 key，
 * 先套该品种的「底板」（脸型/耳型/体型/花纹/毛长等），再叠加照片提取的颜色。
 *
 * key 约定：小写字母/数字/连字符（与 kspet.ts / cats.rs 的 breed 白名单一致）。
 * base 只用 CatSkinConfig 的现有字段；furColor/eyeColorTop 会被照片取色覆盖，这里只作兜底。
 */
export interface CatBreed {
  key: string;
  zh: string;
  en: string;
  /** CLIP 零样本提示词（英文效果最好）。 */
  prompt: string;
  /** 品种底板覆盖值。 */
  base: Partial<CatSkinConfig>;
  /** 照片取不到瞳色时的品种默认瞳色。 */
  defaultEye: string;
  /** 照片取不到毛色时的品种默认毛色。 */
  defaultFur: string;
}

export const CAT_BREEDS: CatBreed[] = [
  {
    key: 'domestic-shorthair',
    zh: '家猫 · 短毛',
    en: 'domestic shorthair',
    prompt: 'a photo of a common domestic shorthair cat',
    base: { faceShape: 'round', earShape: 'cat' },
    defaultEye: '#5a94d6',
    defaultFur: '#8d7b6c',
  },
  {
    key: 'domestic-longhair',
    zh: '家猫 · 长毛',
    en: 'domestic longhair cat',
    prompt: 'a photo of a fluffy common domestic longhair cat',
    base: { faceShape: 'round', earShape: 'cat', muzzleTuft: true, tailFluffy: true },
    defaultEye: '#5a94d6',
    defaultFur: '#8d7b6c',
  },
  {
    key: 'orange-tabby',
    zh: '橘猫',
    en: 'orange tabby cat',
    prompt: 'a photo of a fat orange ginger tabby cat',
    base: { pattern: 'tabby', faceShape: 'round', earShape: 'cat' },
    defaultEye: '#d8a13c',
    defaultFur: '#eda94f',
  },
  {
    key: 'brown-tabby',
    zh: '狸花虎斑',
    en: 'brown tabby cat',
    prompt: 'a photo of a brown grey tabby cat with dark stripes',
    base: { pattern: 'tabby', faceShape: 'round', earShape: 'cat' },
    defaultEye: '#d8b13c',
    defaultFur: '#8a6d52',
  },
  {
    key: 'calico',
    zh: '三花猫',
    en: 'calico cat',
    prompt: 'a photo of a calico cat with orange black and white fur patches',
    base: { pattern: 'calico', faceShape: 'round', earShape: 'cat' },
    defaultEye: '#d8a13c',
    defaultFur: '#e8e2d6',
  },
  {
    key: 'tuxedo',
    zh: '奶牛猫',
    en: 'black and white tuxedo cat',
    prompt: 'a photo of a black and white tuxedo cat with a white chest',
    base: { pattern: 'tuxedo', faceShape: 'round', earShape: 'cat' },
    defaultEye: '#d8b13c',
    defaultFur: '#2c2a2e',
  },
  {
    key: 'british-shorthair',
    zh: '英国短毛猫',
    en: 'british shorthair cat',
    prompt: 'a photo of a british shorthair cat with a round chubby face',
    base: { faceShape: 'round', headWidth: 1.08, earShape: 'round', bodyChubbiness: 1.08, eyeScale: 1.05 },
    defaultEye: '#e0a63c',
    defaultFur: '#7f93a8',
  },
  {
    key: 'american-shorthair',
    zh: '美国短毛猫',
    en: 'american shorthair cat',
    prompt: 'a photo of an american shorthair silver tabby cat',
    base: { pattern: 'tabby', faceShape: 'round', headWidth: 1.05 },
    defaultEye: '#d8b13c',
    defaultFur: '#9aa3ad',
  },
  {
    key: 'ragdoll',
    zh: '布偶猫',
    en: 'ragdoll cat',
    prompt: 'a photo of a ragdoll cat with blue eyes and fluffy light fur',
    base: { pattern: 'bicolor', faceShape: 'oval', earShape: 'round', muzzleTuft: true, tailFluffy: true, bodyChubbiness: 1.12 },
    defaultEye: '#6f9fd8',
    defaultFur: '#efe6dc',
  },
  {
    key: 'siamese',
    zh: '暹罗猫',
    en: 'siamese cat',
    prompt: 'a photo of a siamese cat with a dark face ears paws and blue eyes',
    base: { pattern: 'siamese', faceShape: 'oval', earShape: 'tall' },
    defaultEye: '#5a94d6',
    defaultFur: '#e8ddce',
  },
  {
    key: 'persian',
    zh: '波斯猫',
    en: 'persian cat',
    prompt: 'a photo of a persian cat with a flat face and long fluffy fur',
    base: { muzzleTuft: true, tailFluffy: true, faceShape: 'wide', earShape: 'small', eyeScale: 1.1, bodyChubbiness: 1.1 },
    defaultEye: '#d8a13c',
    defaultFur: '#efe6dc',
  },
  {
    key: 'maine-coon',
    zh: '缅因猫',
    en: 'maine coon cat',
    prompt: 'a photo of a large maine coon cat with a fluffy tail and ear tufts',
    base: { faceShape: 'square', earShape: 'tall', tailShape: 'plume', muzzleTuft: true, tailFluffy: true, bodyChubbiness: 1.15 },
    defaultEye: '#7ba05a',
    defaultFur: '#9a7c5e',
  },
  {
    key: 'exotic-shorthair',
    zh: '异国短毛猫',
    en: 'exotic shorthair garfield cat',
    prompt: 'a photo of an exotic shorthair cat with a flat round face',
    base: { faceShape: 'wide', earShape: 'small', eyeScale: 1.15, noseShape: 'small', bodyChubbiness: 1.12 },
    defaultEye: '#d8a13c',
    defaultFur: '#e8d5b8',
  },
  {
    key: 'scottish-fold',
    zh: '苏格兰折耳猫',
    en: 'scottish fold cat',
    prompt: 'a photo of a scottish fold cat with folded down ears',
    base: { earShape: 'folded', faceShape: 'round', eyeScale: 1.1 },
    defaultEye: '#e0a63c',
    defaultFur: '#b8ab98',
  },
  {
    key: 'norwegian-forest',
    zh: '挪威森林猫',
    en: 'norwegian forest cat',
    prompt: 'a photo of a norwegian forest cat with long fur and a bushy tail',
    base: { faceShape: 'fox', earShape: 'tall', tailShape: 'plume', muzzleTuft: true, tailFluffy: true },
    defaultEye: '#7ba05a',
    defaultFur: '#9a8468',
  },
  {
    key: 'russian-blue',
    zh: '俄罗斯蓝猫',
    en: 'russian blue cat',
    prompt: 'a photo of a russian blue cat with solid grey blue fur',
    base: { pattern: 'solid', faceShape: 'oval', earShape: 'tall' },
    defaultEye: '#5aa469',
    defaultFur: '#8f9bb0',
  },
  {
    key: 'golden-british',
    zh: '金渐层',
    en: 'golden british shorthair cat',
    prompt: 'a photo of a golden shaded british shorthair cat',
    base: { pattern: 'solid', faceShape: 'round', earShape: 'round', bodyChubbiness: 1.08 },
    defaultEye: '#d8a13c',
    defaultFur: '#dcb977',
  },
];

const BREED_MAP = new Map(CAT_BREEDS.map((b) => [b.key, b]));

export function getCatBreed(key: string | undefined | null): CatBreed {
  return (key && BREED_MAP.get(key)) || BREED_MAP.get('domestic-shorthair')!;
}

/** 兜底底板：模型不确定或没识别出来时用（家猫短毛）。 */
export function fallbackBreedKey(): string {
  return 'domestic-shorthair';
}
