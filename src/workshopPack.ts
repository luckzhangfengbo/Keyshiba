import { createZip, type ZipEntry } from './zipWriter.ts';

/**
 * 投稿打包：把当前这只猫打成一份可直接分享的 `.zip`。
 *
 * 工坊没有后端，投稿靠人传：压缩包里放 `pet.kspet`（换装用）、`meta.json`（卡片信息）、
 * 可选 `preview.png`（预览图）和 `README.txt`（怎么用）。以后接线上仓库时，
 * 直接读 `meta.json` 就能建卡，不用再解析文件名。
 */

export const SUBMISSION_FORMAT = 'keyshiba-submission';
export const SUBMISSION_VERSION = 1;

export interface SubmissionMeta {
  format: typeof SUBMISSION_FORMAT;
  version: number;
  title: string;
  author: string;
  /** 投稿简介（最多 180 字）；老包没有这个字段。 */
  description?: string;
  createdAt: string;
  tags: string[];
  deskSkin: string;
  accessories: number;
  /** 是否带自制饰品（内嵌 PNG）。 */
  customAccessories: number;
  files: string[];
}

export interface SubmissionPackInput {
  title: string;
  author: string;
  /** 投稿简介，打包时统一截到 180 字。 */
  description?: string;
  kspet: string;
  tags: string[];
  deskSkin: string;
  accessories: number;
  customAccessories: number;
  /** data:image/png;base64,… 形式的预览图；没有就不放。 */
  previewDataUrl?: string | null;
  createdAt?: Date;
}

export interface SubmissionPack {
  zip: Uint8Array;
  meta: SubmissionMeta;
  fileName: string;
}

export function slugifyFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-');
  return cleaned || 'my-cat';
}

function decodeDataUrl(dataUrl: string): Uint8Array | null {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) return null;
  const [, , base64, payload] = match;
  if (base64) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(payload));
}

export function readmeText(meta: SubmissionMeta, lang: 'zh' | 'en'): string {
  const author = meta.author && meta.author !== '匿名铲屎官' ? meta.author : '';
  if (lang === 'en') {
    return [
      `# ${meta.title}`,
      '',
      `Author: ${author || 'anonymous'}`,
      ...(meta.description ? [`Description: ${meta.description}`] : []),
      `Desk: ${meta.deskSkin}`,
      `Accessories: ${meta.accessories} (custom stickers: ${meta.customAccessories})`,
      '',
      'How to use:',
      `1. Drag \`${slugifyFileName(meta.title)}.kspet\` into the KeyShiba pet window, or`,
      '   open the workshop and use Import.',
      '2. `meta.json` holds the card info used when this pack is published to the plaza.',
      '3. `preview.png` is only for previews; you can delete it safely.',
      '',
      `Generated at ${meta.createdAt}.`,
      '',
    ].join('\n');
  }
  return [
    `# ${meta.title}`,
    '',
    `作者：${meta.author || '匿名铲屎官'}`,
    ...(meta.description ? [`简介：${meta.description}`] : []),
    `键盘：${meta.deskSkin}`,
    `饰品：${meta.accessories} 个（自制 ${meta.customAccessories} 个）`,
    '',
    '怎么用：',
    `1. 把 \`${slugifyFileName(meta.title)}.kspet\` 拖进宠物窗口，或在工坊里点「导入」。`,
    '2. `meta.json` 是投稿卡信息，投稿到广场时用得上。',
    '3. `preview.png` 只是预览图，可以删。',
    '',
    `打包时间：${meta.createdAt}`,
    '',
  ].join('\n');
}

export function buildSubmissionPack(input: SubmissionPackInput, lang: 'zh' | 'en' = 'zh'): SubmissionPack {
  const slug = slugifyFileName(input.title);
  const createdAt = (input.createdAt ?? new Date()).toISOString();
  const files = [`${slug}.kspet`, 'meta.json', 'README.txt'];

  const meta: SubmissionMeta = {
    format: SUBMISSION_FORMAT,
    version: SUBMISSION_VERSION,
    title: input.title,
    author: input.author || '匿名铲屎官',
    description: (input.description ?? '').slice(0, 180),
    createdAt,
    tags: [...input.tags],
    deskSkin: input.deskSkin,
    accessories: input.accessories,
    customAccessories: input.customAccessories,
    files,
  };

  const entries: ZipEntry[] = [{ name: `${slug}.kspet`, data: new TextEncoder().encode(input.kspet) }];

  const preview = input.previewDataUrl ? decodeDataUrl(input.previewDataUrl) : null;
  if (preview && preview.length > 0) {
    meta.files.push('preview.png');
  }

  entries.push({ name: 'meta.json', data: new TextEncoder().encode(`${JSON.stringify(meta, null, 2)}\n`) });
  entries.push({ name: 'README.txt', data: new TextEncoder().encode(readmeText(meta, lang)) });
  if (preview && preview.length > 0) {
    entries.push({ name: 'preview.png', data: preview });
  }

  return {
    zip: createZip(entries, input.createdAt ?? new Date()),
    meta,
    fileName: `${slug}-submission.zip`,
  };
}
