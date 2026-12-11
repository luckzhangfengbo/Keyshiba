import { ACCESSORIES, type AccessoryEntry } from './accessoryCatalog';
import { COMMUNITY_ACCESSORIES } from './communityAccessories';
import type { CatSticker, CatStickerAnchor } from './catSkins';

/**
 * Shared sticker helpers for the 2D canvas engine, the 3D sprite layer and the workshop overlay.
 *
 * Only the accessory id + transform live in a skin file. Artwork is fetched from the original
 * KuroCat CDN on demand and cached by the browser — PNGs are never bundled or committed.
 */

/** Logical-pixel size of a sticker at `scale = 1` (matches the workshop overlay). */
export const STICKER_BASE_SIZE: Record<CatStickerAnchor, number> = {
  headTop: 56,
  face: 36,
  neck: 42,
  tailTip: 30,
};

/** 图鉴内置 + 社区审核通过的配饰；自制饰品在运行时再注册进来。 */
export const ALL_ACCESSORIES: AccessoryEntry[] = [...COMMUNITY_ACCESSORIES, ...ACCESSORIES];

const entries = new Map<string, AccessoryEntry>(ALL_ACCESSORIES.map((entry) => [entry.id, entry]));

export function stickerEntry(id: string): AccessoryEntry | undefined {
  return entries.get(id);
}

export function stickerSourceUrl(id: string): string | undefined {
  return entries.get(id)?.sourceUrl;
}

/**
 * 自制饰品：把 `.kspet` 里内嵌的 PNG 注册成虚拟图鉴条目。
 * 注册后 2D 画布、3D sprite、工坊 DOM 层都按同一套 id 取图，和社区饰品完全同构。
 */
export function registerStickerPng(
  id: string,
  png: string,
  anchor: CatStickerAnchor,
  title = '自制饰品',
): void {
  if (!id || !png || entries.has(id)) return;
  const data = png.startsWith('data:') ? png.slice(png.indexOf(',') + 1) : png;
  if (!data) return;
  entries.set(id, {
    id,
    slug: id,
    title,
    author: '我自己',
    description: '自己上传的饰品',
    tags: ['自制'],
    anchor,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotation: 0,
    sourceUrl: `data:image/png;base64,${data}`,
  });
}

/** 从图库删掉自制饰品时一并清掉注册与图片缓存（内置饰品不会调用）。 */
export function forgetSticker(id: string): void {
  entries.delete(id);
  images.delete(id);
  cachedDataUrls.delete(id);
  primed.delete(id);
}

/** 佩戴列表里凡带内嵌 PNG 的，先注册再画（导入、撤销、启动都走这里兜底）。 */
export function ensureStickerPngs(items: CatSticker[] | undefined): void {
  if (!items) return;
  for (const item of items) {
    if (item.png) registerStickerPng(item.id, item.png, item.anchor, item.title ?? '自制饰品');
  }
}

interface StickerImageState {
  img: HTMLImageElement;
  ready: boolean;
  failed: boolean;
  waiters: Set<() => void>;
}

const images = new Map<string, StickerImageState>();

type InvokeFn = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
let invokePromise: Promise<InvokeFn | null> | null = null;

/** Tauri IPC is only available inside the desktop app; the web workshop has no cache backend. */
function getInvoke(): Promise<InvokeFn | null> {
  if (!invokePromise) {
    invokePromise = (async () => {
      if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return null;
      try {
        const mod = await import('@tauri-apps/api/core');
        return mod.invoke as InvokeFn;
      } catch {
        return null;
      }
    })();
  }
  return invokePromise;
}

const cachedDataUrls = new Map<string, string>();
const primed = new Set<string>();
const saveAttempted = new Set<string>();

/** Looks up the local artwork cache once per id; a hit replaces the in-flight CDN request. */
async function primeCache(id: string): Promise<void> {
  if (primed.has(id)) return;
  primed.add(id);
  const invoke = await getInvoke();
  if (!invoke) return;
  try {
    const dataUrl = await invoke('load_accessory_png', { id });
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png')) {
      cachedDataUrls.set(id, dataUrl);
      const state = images.get(id);
      if (state && !state.ready) state.img.src = dataUrl;
    }
  } catch {
    // Cache is best-effort: the CDN copy is already loading.
  }
}

/** Persists a successfully rendered CDN image so the next launch works offline. */
async function cacheToDisk(id: string, url: string): Promise<void> {
  if (saveAttempted.has(id) || cachedDataUrls.has(id)) return;
  saveAttempted.add(id);
  const invoke = await getInvoke();
  if (!invoke) return;
  try {
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok) return;
    const blob = await response.blob();
    if (blob.size === 0 || blob.size > 1024 * 1024) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (!base64) return;
    await invoke('save_accessory_png', { id, data: base64 });
    cachedDataUrls.set(id, dataUrl);
  } catch {
    // Offline or blocked fetch: the image is already visible from the CDN response.
  }
}

/**
 * Returns the artwork element, starting a CORS-enabled download on first use.
 *
 * The element is returned even while it is still decoding; check `img.complete` (or assign it to
 * a texture and call `needsUpdate` from `onReady`) before relying on its pixels.
 */
export function stickerImageElement(id: string, onReady?: () => void): HTMLImageElement | null {
  const url = stickerSourceUrl(id);
  if (!url) return null;
  let state = images.get(id);
  if (!state) {
    void primeCache(id);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const created: StickerImageState = { img, ready: false, failed: false, waiters: new Set() };
    const settle = () => {
      for (const waiter of created.waiters) waiter();
      created.waiters.clear();
    };
    img.addEventListener('load', () => {
      created.ready = true;
      created.failed = false;
      settle();
      if (!url.startsWith('data:') && !cachedDataUrls.has(id)) void cacheToDisk(id, url);
    });
    img.addEventListener('error', () => {
      created.failed = true;
      settle();
    });
    img.src = cachedDataUrls.get(id) ?? url;
    images.set(id, created);
    state = created;
  }
  if (onReady && !state.ready && !state.failed) state.waiters.add(onReady);
  return state.img;
}

/** Same as {@link stickerImageElement}, but only yields the element once its pixels are usable. */
export function ensureStickerImage(id: string, onReady?: () => void): HTMLImageElement | null {
  const img = stickerImageElement(id, onReady);
  if (!img) return null;
  return images.get(id)?.ready ? img : null;
}

/** Combination of catalog defaults and the wearer's own transform. */
export interface StickerVisual {
  entry: AccessoryEntry | undefined;
  anchor: CatStickerAnchor;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
}

export function stickerVisual(item: CatSticker): StickerVisual {
  const entry = entries.get(item.id);
  return {
    entry,
    anchor: item.anchor,
    offsetX: (entry?.offsetX ?? 0) + item.offsetX,
    offsetY: (entry?.offsetY ?? 0) + item.offsetY,
    scale: (entry?.scale ?? 1) * item.scale,
    rotation: (entry?.rotation ?? 0) + item.rotation,
  };
}

export function stickerTitle(id: string): string {
  return entries.get(id)?.title ?? id;
}
