import { ensureStickerPngs, stickerImageElement } from './accessoryArt';
import { KeyShibaEngine } from './catEngine';
import type { CatSkinConfig } from './catSkins';
import type { PetAccessory } from './kspet';

/** 卡片缩略图：共享一个离屏 2D 引擎，串行渲染，滚动可见才触发。 */

const THUMB_W = 168;
const THUMB_H = 176;

let engine: KeyShibaEngine | null = null;
let sourceCanvas: HTMLCanvasElement | null = null;
let workCanvas: HTMLCanvasElement | null = null;

type Job = {
  skin: CatSkinConfig;
  accessories?: PetAccessory[];
  img?: HTMLImageElement;
  resolve?: (url: string | null) => void;
};
const queue: Job[] = [];
const cache = new Map<string, string>();
let pumping = false;

let observer: IntersectionObserver | null = null;

function cacheKey(skin: CatSkinConfig, accessories?: PetAccessory[]): string {
  // 饰品必须进缓存键：同一只猫戴不同饰品不能命中同一张缩略图。
  const accKey = (accessories ?? [])
    .map((a) => `${a.id}@${a.anchor}:${a.offsetX},${a.offsetY}:${a.scale}:${a.rotation}:${a.png ? 'custom' : ''}`)
    .join(';');
  return [
    skin.id ?? 'draft',
    skin.furColor ?? '',
    skin.furSecondaryColor ?? '',
    skin.bellyBibColor ?? '',
    skin.pattern ?? '',
    skin.faceShape ?? '',
    skin.earShape ?? '',
    skin.tailShape ?? '',
    skin.eyeColorTop ?? '',
    skin.eyeColorBottom ?? '',
    skin.rightEyeColorTop ?? '',
    skin.rightEyeColorBottom ?? '',
    accKey,
  ].join('|');
}

function ensureEngine(): KeyShibaEngine {
  if (engine) return engine;
  sourceCanvas = document.createElement('canvas');
  workCanvas = document.createElement('canvas');
  workCanvas.width = THUMB_W;
  workCanvas.height = THUMB_H;
  engine = new KeyShibaEngine(sourceCanvas, { embedded: true, allowDeepSleepFreeze: false });
  return engine;
}

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

/** 等饰品 PNG 解码完成，否则冷缓存下截图会漏画饰品（投稿预览图也复用）。 */
export function waitStickerImages(items: PetAccessory[]): Promise<void> {
  ensureStickerPngs(items);
  if (items.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let left = items.length;
    const done = () => { if (--left <= 0) resolve(); };
    for (const item of items) {
      let called = false;
      const once = () => { if (!called) { called = true; done(); } };
      const img = stickerImageElement(item.id, once);
      if (!img || (img.complete && img.naturalWidth > 0)) {
        once();
      } else {
        // 加载失败也会回调；超时兜底避免永久挂起。
        setTimeout(once, 4000);
      }
    }
  });
}

async function capture(skin: CatSkinConfig, accessories?: PetAccessory[]): Promise<string | null> {
  const instance = ensureEngine();
  const src = sourceCanvas;
  const work = workCanvas;
  if (!src || !work) return null;
  if (accessories?.length) await waitStickerImages(accessories);
  // 2D 引擎的 drawStickerAccessories 读 customSkin.accessories；必须把饰品拼进 skin。
  instance.setCatAppearance(skin.id ?? 'black', { ...skin, accessories });
  instance.resize();
  instance.start();
  await nextFrame();
  await nextFrame();
  const ctx = work.getContext('2d');
  instance.stop();
  if (!ctx) return null;
  ctx.clearRect(0, 0, work.width, work.height);
  ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, THUMB_W, THUMB_H);
  return work.toDataURL('image/png');
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length) {
      const job = queue.shift();
      if (!job) break;
      const key = cacheKey(job.skin, job.accessories);
      let url = cache.get(key) ?? null;
      if (!url) {
        // 单张渲染失败不能卡死整条队列，否则之后所有卡片缩略图都空白。
        try {
          url = await capture(job.skin, job.accessories);
        } catch {
          url = null;
        }
        if (url) cache.set(key, url);
      }
      if (url) {
        if (job.img) {
          job.img.src = url;
          job.img.classList.add('is-ready');
        }
        job.resolve?.(url);
      } else {
        job.resolve?.(null);
      }
    }
  } finally {
    pumping = false;
  }
}

function enqueue(job: Job): void {
  const key = cacheKey(job.skin, job.accessories);
  const hit = cache.get(key);
  if (hit) {
    if (job.img) {
      job.img.src = hit;
      job.img.classList.add('is-ready');
    }
    job.resolve?.(hit);
    return;
  }
  queue.push(job);
  void pump();
}

/** 单张立即要缩略图（我的投稿这类少量卡片用），插队优先渲染。 */
export function requestCatThumb(
  skin: CatSkinConfig,
  accessories?: PetAccessory[],
): Promise<string | null> {
  const key = cacheKey(skin, accessories);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    queue.unshift({ skin, accessories, resolve });
    void pump();
  });
}

function ensureObserver(): IntersectionObserver {
  if (observer) return observer;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target as HTMLImageElement;
        const job = thumbSkins.get(img);
        observer?.unobserve(img);
        if (!job) continue;
        enqueue({ skin: job.skin, accessories: job.accessories, img });
      }
    },
    { rootMargin: '160px' },
  );
  return observer;
}

const thumbSkins = new WeakMap<HTMLImageElement, { skin: CatSkinConfig; accessories?: PetAccessory[] }>();

/** 给卡片里的 <img> 挂上懒加载缩略图；离屏渲染完成后自动填充。 */
export function observeCatThumb(
  img: HTMLImageElement,
  skin: CatSkinConfig,
  accessories?: PetAccessory[],
): void {
  img.classList.add('ws-card-thumb');
  img.alt = '';
  img.decoding = 'async';
  img.loading = 'lazy';
  thumbSkins.set(img, { skin, accessories });
  ensureObserver().observe(img);
}

export function disposeCatThumbs(): void {
  observer?.disconnect();
  observer = null;
  queue.length = 0;
  cache.clear();
  engine?.stop();
  engine = null;
  sourceCanvas = null;
  workCanvas = null;
}
