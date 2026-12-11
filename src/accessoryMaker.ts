import type { CatStickerAnchor } from './catSkins';
import { cutWhiteBackground } from './imageCutout';
import { KSPET_MAX_ACCESSORY_PNG } from './kspet';

/**
 * 自制饰品：把用户上传的图处理成「去白底 + 裁边 + 限尺寸」的 PNG。
 *
 * 去白底用从四边泛洪填充，只吃掉与外界相连的白色，不会把图里本来该白的眼睛/高光挖空；
 * 最后裁到内容边界，避免贴纸带着一大圈透明边、缩放时手感发飘。
 */

export interface MadeAccessory {
  id: string;
  title: string;
  /** 不带 data: 前缀的 base64 PNG。 */
  png: string;
  anchor: CatStickerAnchor;
  width: number;
  height: number;
}

const MAX_SIDE = 512;

function hashId(payload: string, anchor: CatStickerAnchor): string {
  let hash = 5381;
  for (let i = 0; i < payload.length; i += 1) {
    hash = ((hash << 5) + hash + payload.charCodeAt(i)) | 0;
  }
  const code = (hash >>> 0).toString(36).slice(0, 6);
  return `custom-${anchor.toLowerCase()}-${code}`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('这张图读不出来'));
    };
    img.src = url;
  });
}

function contentBox(data: ImageData): { x: number; y: number; w: number; h: number } | null {
  const { width, height } = data;
  const pixels = data.data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3] < 8) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function toBase64(canvas: HTMLCanvasElement): string {
  const url = canvas.toDataURL('image/png');
  return url.slice(url.indexOf(',') + 1);
}

export async function makeAccessoryFromFile(file: File, anchor: CatStickerAnchor): Promise<MadeAccessory> {
  if (!file.type.startsWith('image/')) throw new Error('请选一张图片（PNG 最好）');
  if (file.size > 4 * 1024 * 1024) throw new Error('图片太大了（上限 4 MB）');
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const sourceW = Math.max(1, Math.round(img.naturalWidth * scale));
  const sourceH = Math.max(1, Math.round(img.naturalHeight * scale));

  const work = document.createElement('canvas');
  work.width = sourceW;
  work.height = sourceH;
  const ctx = work.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片处理');
  ctx.drawImage(img, 0, 0, sourceW, sourceH);
  const imageData = ctx.getImageData(0, 0, sourceW, sourceH);
  cutWhiteBackground(imageData);
  ctx.putImageData(imageData, 0, 0);

  const box = contentBox(imageData);
  if (!box) throw new Error('这张图去掉白底后是空的');

  const pad = 2;
  const outW = Math.min(MAX_SIDE, box.w + pad * 2);
  const outH = Math.min(MAX_SIDE, box.h + pad * 2);
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('浏览器不支持图片处理');
  outCtx.imageSmoothingEnabled = true;
  outCtx.drawImage(work, box.x, box.y, box.w, box.h, pad, pad, Math.min(box.w, outW - pad * 2), Math.min(box.h, outH - pad * 2));

  let png = toBase64(out);
  let shrink = 1;
  while (png.length > KSPET_MAX_ACCESSORY_PNG && shrink > 0.2) {
    shrink *= 0.8;
    const next = document.createElement('canvas');
    next.width = Math.max(32, Math.round(outW * shrink));
    next.height = Math.max(32, Math.round(outH * shrink));
    const nextCtx = next.getContext('2d');
    if (!nextCtx) break;
    nextCtx.imageSmoothingEnabled = true;
    nextCtx.drawImage(out, 0, 0, next.width, next.height);
    png = toBase64(next);
  }
  if (png.length > KSPET_MAX_ACCESSORY_PNG) throw new Error('这张图太复杂了，换张小一点的试试');

  const rawName = file.name.replace(/\.[^.]+$/, '').trim();
  return {
    id: hashId(png, anchor),
    title: (rawName || '自制饰品').slice(0, 16),
    png,
    anchor,
    width: outW,
    height: outH,
  };
}
