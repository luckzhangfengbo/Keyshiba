import { KeyShibaEngine, type PartTextureState } from './catEngine';
import type { CatSkinConfig } from './catSkins';
import type { DeskSkinId } from './deskSkins';
import type { PetAccessory } from './kspet';
import { AccessoryLayer } from './workshopAccessories';
import { translateDom } from './workshopI18n';

/**
 * 动作试玩弹窗：用一台独立的小号 2D 引擎实时演动作。
 *
 * 9 个动作全部走引擎已有的 `trigger*Demo`，不另写动画；关掉弹窗就 `stop()`，
 * 不在后台常驻一台引擎。点赞只记本机（没有后端），复制链接给的是可分享的工坊地址。
 */

export interface ActionTrialOptions {
  getSkin: () => CatSkinConfig;
  getPartTextures: () => PartTextureState | null;
  getDeskSkin: () => DeskSkinId;
  /** 当前佩戴的饰品，试玩里只读展示，和主预览一致。 */
  getWorn: () => PetAccessory[];
  getAuthor: () => string;
  /** 有模板 slug 时给带参数的深链，否则给当前工坊地址。 */
  getShareUrl: () => string;
  /** 广场卡片的点赞种子（preset/entry id）；自捏猫返回 null，回退到按名字记。 */
  getLikeSeed?: () => string | null;
  /** 与广场卡片一致的基准点赞数。 */
  getBaseLikes?: (seed: string) => number;
  toast: (message: string) => void;
}

export interface ActionTrial {
  open: () => void;
}

const LIKES_KEY = 'keyshiba.workshop.likes';

const ACTIONS: { id: string; label: string; run: (engine: KeyShibaEngine) => void }[] = [
  { id: 'happy', label: '摸摸头', run: (engine) => engine.triggerHappyDemo(2600) },
  { id: 'curious', label: '歪头好奇', run: (engine) => engine.triggerCuriousDemo(3500) },
  { id: 'sleep', label: '睡觉', run: (engine) => engine.triggerSleepDemo() },
  { id: 'doze', label: '打盹', run: (engine) => engine.triggerDozeDemo() },
  { id: 'yawn', label: '打哈欠', run: (engine) => engine.triggerYawnDemo() },
  { id: 'stretch', label: '伸懒腰', run: (engine) => engine.triggerStretchDemo() },
  { id: 'groom', label: '舔毛', run: (engine) => engine.triggerGroomDemo() },
  { id: 'knead', label: '踩奶', run: (engine) => engine.triggerKneadDemo() },
  { id: 'boop', label: '戳鼻子', run: (engine) => engine.triggerBoopDemo() },
];

function readLikes(): string[] {
  try {
    const raw = localStorage.getItem(LIKES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeLikes(list: string[]): void {
  try {
    localStorage.setItem(LIKES_KEY, JSON.stringify(list));
  } catch {
    // 隐私模式写不了，点赞只在本次弹窗里生效
  }
}

/** 本地是否点过这个 key 的赞；广场卡片与试玩弹窗共用同一口径。 */
export function hasLocalLike(key: string): boolean {
  return readLikes().includes(key);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function createActionTrial(opts: ActionTrialOptions): ActionTrial {
  let engine: KeyShibaEngine | null = null;
  let stickerLayer: AccessoryLayer | null = null;

  const backdrop = el('div', 'wa-backdrop');
  backdrop.hidden = true;
  const dialog = el('div', 'wa-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '动作试玩');

  const head = el('div', 'wa-head');
  const title = el('span', 'wa-title');
  title.textContent = '动作试玩';
  const close = el('button', 'wa-close');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '关闭动作试玩');
  head.append(title, close);

  const preview = el('div', 'wa-preview');
  // 画布与饰品层同处一个精确 280×240 的定位容器，贴纸坐标才能和主预览一致。
  const stage = el('div', 'wa-stage');
  const canvas = el('canvas', 'wa-canvas');
  canvas.width = 280;
  canvas.height = 240;
  canvas.setAttribute('aria-label', '小猫动作预览');
  stage.appendChild(canvas);
  const tip = el('span', 'wa-tip');
  tip.textContent = '2D 引擎实时演出';
  preview.append(stage, tip);

  const grid = el('div', 'wa-grid');
  for (const action of ACTIONS) {
    const btn = el('button', 'wa-action');
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      ensureEngine();
      action.run(engine as KeyShibaEngine);
    });
    grid.appendChild(btn);
  }

  const foot = el('div', 'wa-foot');
  const author = el('span', 'wa-author');
  const like = el('button', 'ws-btn ws-btn-ghost');
  like.type = 'button';
  const copy = el('button', 'ws-btn ws-btn-ghost');
  copy.type = 'button';
  copy.textContent = '复制链接';
  copy.style.marginLeft = 'auto';
  foot.append(author, like, copy);

  dialog.append(head, preview, grid, foot);
  backdrop.appendChild(dialog);

  function likeKey(): string {
    return opts.getLikeSeed?.() ?? `${opts.getAuthor() || '匿名铲屎官'} / ${title.dataset.name ?? ''}`;
  }

  function syncLike(): void {
    const seed = opts.getLikeSeed?.() ?? null;
    const base = seed ? (opts.getBaseLikes?.(seed) ?? 0) : 0;
    const liked = hasLocalLike(likeKey());
    const count = base + (liked ? 1 : 0);
    like.textContent = liked ? `♥ 已点赞 ${count}` : `♡ 点赞 ${count}`;
    like.setAttribute('aria-pressed', liked ? 'true' : 'false');
  }

  like.addEventListener('click', () => {
    const key = likeKey();
    const list = readLikes();
    const next = list.includes(key) ? list.filter((item) => item !== key) : [...list, key];
    writeLikes(next);
    syncLike();
    translateDom(foot);
  });

  copy.addEventListener('click', () => {
    const url = opts.getShareUrl();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => opts.toast('链接已复制'),
        () => opts.toast('复制失败，手动拷地址栏吧'),
      );
    } else {
      opts.toast('这个浏览器不给剪贴板权限');
    }
  });

  close.addEventListener('click', () => hide());
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) hide();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) hide();
  });

  function ensureEngine(): void {
    if (engine) return;
    engine = new KeyShibaEngine(canvas, { embedded: true, allowDeepSleepFreeze: false });
    engine.setCatAppearance('black', opts.getSkin());
    // 只读饰品层：挂到预览容器上，与主预览戴的一模一样；不接交互回调。
    stage.classList.add('wa-preview-readonly');
    stickerLayer = new AccessoryLayer(stage, engine, () => {}, undefined);
  }

  function applyCurrent(): void {
    ensureEngine();
    const active = engine as KeyShibaEngine;
    active.setCatAppearance('black', opts.getSkin());
    const textures = opts.getPartTextures();
    active.setPartTextures(textures);
    const desk = opts.getDeskSkin();
    active.setDeskSkin(desk, desk, true);
    stickerLayer?.set(opts.getWorn());
  }

  function open(): void {
    backdrop.hidden = false;
    // 上次关闭时销毁了饰品层，重开时引擎还在但要重建只读层。
    if (engine && !stickerLayer) {
      stage.classList.add('wa-preview-readonly');
      stickerLayer = new AccessoryLayer(stage, engine, () => {}, undefined);
    }
    dialog.scrollTop = 0;
    title.dataset.name = opts.getSkin().name || '我的小猫';
    author.textContent = opts.getAuthor() ? `by ${opts.getAuthor()}` : 'by 匿名铲屎官';
    syncLike();
    applyCurrent();
    engine?.resize();
    engine?.start();
    translateDom(backdrop);
    close.focus();
  }

  function hide(): void {
    backdrop.hidden = true;
    stickerLayer?.destroy();
    stickerLayer = null;
    engine?.stop();
  }

  document.body.appendChild(backdrop);

  return { open };
}
