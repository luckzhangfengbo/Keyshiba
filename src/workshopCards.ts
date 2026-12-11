import { KeyShibaEngine } from './catEngine';
import type { CatSkinConfig } from './catSkins';

/** 卡片缩略图：共享一个离屏 2D 引擎，串行渲染，滚动可见才触发。 */

const THUMB_W = 168;
const THUMB_H = 176;

let engine: KeyShibaEngine | null = null;
let sourceCanvas: HTMLCanvasElement | null = null;
let workCanvas: HTMLCanvasElement | null = null;

type Job = { skin: CatSkinConfig; img?: HTMLImageElement; resolve?: (url: string | null) => void };
const queue: Job[] = [];
const cache = new Map<string, string>();
let pumping = false;

let observer: IntersectionObserver | null = null;

function cacheKey(skin: CatSkinConfig): string {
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

async function capture(skin: CatSkinConfig): Promise<string | null> {
  const instance = ensureEngine();
  const src = sourceCanvas;
  const work = workCanvas;
  if (!src || !work) return null;
  instance.setCatAppearance(skin.id ?? 'black', skin);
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
      const key = cacheKey(job.skin);
      let url = cache.get(key) ?? null;
      if (!url) {
        // 单张渲染失败不能卡死整条队列，否则之后所有卡片缩略图都空白。
        try {
          url = await capture(job.skin);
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
  const key = cacheKey(job.skin);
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
export function requestCatThumb(skin: CatSkinConfig): Promise<string | null> {
  const hit = cache.get(cacheKey(skin));
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    queue.unshift({ skin, resolve });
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
        const skin = thumbSkins.get(img);
        observer?.unobserve(img);
        if (!skin) continue;
        enqueue({ skin, img });
      }
    },
    { rootMargin: '160px' },
  );
  return observer;
}

const thumbSkins = new WeakMap<HTMLImageElement, CatSkinConfig>();

/** 给卡片里的 <img> 挂上懒加载缩略图；离屏渲染完成后自动填充。 */
export function observeCatThumb(img: HTMLImageElement, skin: CatSkinConfig): void {
  img.classList.add('ws-card-thumb');
  img.alt = '';
  img.decoding = 'async';
  img.loading = 'lazy';
  thumbSkins.set(img, skin);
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
