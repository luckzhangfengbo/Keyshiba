import { CAT_BREEDS } from './catBreeds.ts';

/**
 * CLIP 零样本候选标签（英文提示词效果最好）。
 * 每组独立 softmax；文本嵌入在构建期预计算（scripts/build-cat-clip-labels.mjs），
 * 运行时只下载视觉塔。标签改了必须重新跑预计算脚本。
 */

export interface LabelGroup {
  id: 'gate' | 'pattern' | 'breed' | 'ears';
  labels: string[];
}

const ENSEMBLE = (text: string): string[] => [
  `a photo of ${text}`,
  `a cropped photo of ${text}`,
];

export const LABEL_GROUPS: LabelGroup[] = [
  {
    id: 'gate',
    labels: [
      ...ENSEMBLE('a cat'),
      ...ENSEMBLE('a dog'),
      ...ENSEMBLE('a person'),
      ...ENSEMBLE('food on a plate'),
      ...ENSEMBLE('a landscape scene'),
      ...ENSEMBLE('a vehicle'),
    ],
  },
  {
    id: 'pattern',
    labels: [
      ...ENSEMBLE('a solid color cat with no markings'),
      ...ENSEMBLE('a tabby cat with striped fur'),
      ...ENSEMBLE('a calico cat with orange black and white patches'),
      ...ENSEMBLE('a tuxedo cat with a black coat and white chest and paws'),
      ...ENSEMBLE('a bicolor cat with white patches on its body'),
      ...ENSEMBLE('a colorpoint cat with a dark face dark ears and dark paws'),
    ],
  },
  {
    id: 'breed',
    labels: CAT_BREEDS.flatMap((b) => ENSEMBLE(b.prompt.replace(/^a photo of /, ''))),
  },
  {
    id: 'ears',
    labels: [
      ...ENSEMBLE('a cat with upright pointed ears'),
      ...ENSEMBLE('a cat with folded down ears'),
      ...ENSEMBLE('a cat with very large wide ears'),
    ],
  },
];

/** 花纹组标签 → CatPattern。 */
export const PATTERN_LABEL_TO_PATTERN = [
  'solid',
  'tabby',
  'calico',
  'tuxedo',
  'bicolor',
  'siamese',
] as const;

export const GATE_CAT_LABEL_COUNT = 2; // ENSEMBLE('a cat')
