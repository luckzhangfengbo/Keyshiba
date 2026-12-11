import { createZip, type ZipEntry } from './zipWriter.ts';
import type { AccessoryAnchor } from './accessoryCatalog';
import type { DeskLook } from './customDeskSkins';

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

// —— 配饰投稿包：accessory.png + meta.json + README.txt ——
export const ACCESSORY_SUBMISSION_FORMAT = 'keyshiba-accessory';
export const DESK_SUBMISSION_FORMAT = 'keyshiba-desk';
export const SUBMISSION_TYPE_VERSION = 1;

export interface AccessorySubmissionInput {
  title: string;
  author: string;
  description?: string;
  tags: string[];
  anchor: AccessoryAnchor;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  /** 不带 data: 前缀的 base64 PNG。 */
  png: string;
  createdAt?: Date;
}

export interface AccessorySubmissionPack {
  zip: Uint8Array;
  fileName: string;
  meta: Record<string, unknown>;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function buildAccessorySubmissionPack(
  input: AccessorySubmissionInput,
  lang: 'zh' | 'en' = 'zh',
): AccessorySubmissionPack {
  const slug = slugifyFileName(input.title);
  const createdAt = (input.createdAt ?? new Date()).toISOString();
  const meta = {
    format: ACCESSORY_SUBMISSION_FORMAT,
    version: SUBMISSION_TYPE_VERSION,
    title: input.title,
    author: input.author || '匿名铲屎官',
    description: (input.description ?? '').slice(0, 180),
    createdAt,
    tags: [...input.tags],
    anchor: input.anchor,
    offsetX: input.offsetX,
    offsetY: input.offsetY,
    scale: input.scale,
    rotation: input.rotation,
  };
  const readme = lang === 'en'
    ? `# ${meta.title}\n\nAccessory submission.\nAnchor: ${meta.anchor}\n\nDrop \`accessory.png\` into the workshop to test; \`meta.json\` holds the placement.\n`
    : `# ${meta.title}\n\n配饰投稿。\n挂载位置：${meta.anchor}\n位移：${meta.offsetX}, ${meta.offsetY} · 缩放 ${meta.scale} · 旋转 ${meta.rotation}°\n\n把 \`accessory.png\` 拖进工坊就能试戴；\`meta.json\` 是投稿卡与摆位信息。\n`;
  const entries: ZipEntry[] = [
    { name: 'accessory.png', data: base64ToBytes(input.png) },
    { name: 'meta.json', data: new TextEncoder().encode(`${JSON.stringify(meta, null, 2)}\n`) },
    { name: 'README.txt', data: new TextEncoder().encode(readme) },
  ];
  return {
    zip: createZip(entries, input.createdAt ?? new Date()),
    fileName: `${slug}-accessory.zip`,
    meta,
  };
}

// —— 键鼠投稿包：desk.json + meta.json + README.txt（可选 preview.png） ——
export interface DeskSubmissionInput {
  title: string;
  author: string;
  description?: string;
  tags: string[];
  look: DeskLook;
  /** data:image/png;base64,… 形式的预览图；没有就不放。 */
  previewDataUrl?: string | null;
  createdAt?: Date;
}

export interface DeskSubmissionPack {
  zip: Uint8Array;
  fileName: string;
  meta: Record<string, unknown>;
}

export function buildDeskSubmissionPack(
  input: DeskSubmissionInput,
  lang: 'zh' | 'en' = 'zh',
): DeskSubmissionPack {
  const slug = slugifyFileName(input.title);
  const createdAt = (input.createdAt ?? new Date()).toISOString();
  const meta = {
    format: DESK_SUBMISSION_FORMAT,
    version: SUBMISSION_TYPE_VERSION,
    title: input.title,
    author: input.author || '匿名铲屎官',
    description: (input.description ?? '').slice(0, 180),
    createdAt,
    tags: [...input.tags],
  };
  const readme = lang === 'en'
    ? `# ${meta.title}\n\nKeyboard + mouse color scheme.\n\`desk.json\` is the DeskLook (colors/shapes/mat). No images required.\n`
    : `# ${meta.title}\n\n键鼠配色投稿。\n\`desk.json\` 是 8 色键鼠方案（配色/造型/桌垫），程序化渲染，不需要图片。\n`;
  const entries: ZipEntry[] = [
    { name: 'desk.json', data: new TextEncoder().encode(`${JSON.stringify(input.look, null, 2)}\n`) },
    { name: 'meta.json', data: new TextEncoder().encode(`${JSON.stringify(meta, null, 2)}\n`) },
    { name: 'README.txt', data: new TextEncoder().encode(readme) },
  ];
  const preview = input.previewDataUrl ? decodeDataUrl(input.previewDataUrl) : null;
  if (preview && preview.length > 0) entries.push({ name: 'preview.png', data: preview });
  return {
    zip: createZip(entries, input.createdAt ?? new Date()),
    fileName: `${slug}-desk.zip`,
    meta,
  };
}
