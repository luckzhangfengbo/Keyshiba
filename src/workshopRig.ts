import { KeyShibaEngine, type PartTextureState } from './catEngine';
import type { CatSkinConfig } from './catSkins';
import { RIG_HANDLES, rigDragToShape, rigHandleReadout, type RigHandleId } from './rigHandles';

/**
 * 调骨架：在 2D 预览上拖 7 个圆点改比例，旁边并排渲染左转 / 正脸 / 右转三视图查接缝。
 * 三视图用独立离屏引擎渲染，只截帧，不进主舞台。
 */

export interface RigStudio {
  /** 放在「骨架」标签页里的面板内容。 */
  root: HTMLElement;
  setActive(active: boolean): void;
  /** 皮肤变了以后刷新读数与三视图（内部防抖）。 */
  refresh(): void;
  destroy(): void;
}

interface RigStudioOptions {
  engine: KeyShibaEngine;
  canvas: HTMLCanvasElement;
  frame: HTMLElement;
  /** 当前预览模式；3D 下手柄改用 3D 投影落点，且不再依赖 2D canvas 的可见性。 */
  getRenderMode?: () => '2d' | '3d';
  /** 当前承载手柄坐标的画布（3D 模式下是 canvas3d）。 */
  getAnchorCanvas?: () => HTMLCanvasElement;
  getRigAnchorsScreen?: () => Array<{ id: RigHandleId; x: number; y: number }>;
  getSkin: () => CatSkinConfig;
  getPartTextures: () => PartTextureState | null;
  /** 拖动过程中即时写回皮肤（不推历史）。 */
  onChange: (patch: Partial<CatSkinConfig>) => void;
  /** 松手 / 恢复默认后推一次历史。 */
  onCommit: () => void;
  onReset: () => void;
}

const TURNS = [-1, 0, 1] as const;
const TURN_LABELS = ['左转', '正脸', '右转'] as const;
const VIEW_W = 168;
const VIEW_H = 182;

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

function cloneSkin(skin: CatSkinConfig): CatSkinConfig {
  return JSON.parse(JSON.stringify(skin)) as CatSkinConfig;
}

export function createRigStudio(options: RigStudioOptions): RigStudio {
  const {
    engine,
    canvas,
    frame,
    getRenderMode,
    getAnchorCanvas,
    getRigAnchorsScreen,
    getSkin,
    getPartTextures,
    onChange,
    onCommit,
    onReset,
  } = options;

  // ---- 面板 ----
  const root = document.createElement('div');
  root.className = 'ws-rig';

  const head = document.createElement('div');
  head.className = 'ws-rig-head';
  const title = document.createElement('span');
  title.className = 'ws-rig-title';
  title.textContent = '拖小猫身上的橙点改比例';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'ws-btn ws-btn-ghost';
  reset.textContent = '恢复默认体型';
  reset.addEventListener('click', () => {
    onReset();
    refresh();
  });
  head.append(title, reset);

  const list = document.createElement('ul');
  list.className = 'ws-rig-list';
  const readouts = new Map<RigHandleId, HTMLElement>();
  for (const def of RIG_HANDLES) {
    const item = document.createElement('li');
    item.className = 'ws-rig-item';
    const name = document.createElement('span');
    name.className = 'ws-rig-item-name';
    name.textContent = def.label;
    const value = document.createElement('span');
    value.className = 'ws-rig-item-value';
    value.textContent = rigHandleReadout(def.id, getSkin());
    item.append(name, value);
    item.title = def.hint;
    list.appendChild(item);
    readouts.set(def.id, value);
  }

  const views = document.createElement('div');
  views.className = 'ws-rig-views';
  const viewCanvases: HTMLCanvasElement[] = [];
  for (let i = 0; i < TURN_LABELS.length; i += 1) {
    const figure = document.createElement('figure');
    figure.className = 'ws-rig-view';
    const cv = document.createElement('canvas');
    cv.width = VIEW_W;
    cv.height = VIEW_H;
    cv.setAttribute('aria-label', `${TURN_LABELS[i]}的小猫`);
    const caption = document.createElement('figcaption');
    caption.textContent = TURN_LABELS[i];
    figure.append(cv, caption);
    views.appendChild(figure);
    viewCanvases.push(cv);
  }

  const note = document.createElement('p');
  note.className = 'ws-rig-note';
  note.textContent = '三视图和预览用同一套贴图，转头时花纹错位一眼就能看出来。';

  root.append(head, list, views, note);

  // ---- 舞台上覆盖的手柄 ----
  const overlay = document.createElement('div');
  overlay.className = 'ws-rig-overlay';
  overlay.hidden = true;
  frame.appendChild(overlay);

  const dots = new Map<RigHandleId, HTMLButtonElement>();
  for (const def of RIG_HANDLES) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'ws-rig-dot';
    dot.dataset.handle = def.id;
    dot.title = `${def.label} · ${def.hint}`;
    dot.setAttribute('aria-label', `${def.label}：${def.hint}`);
    const label = document.createElement('span');
    label.className = 'ws-rig-dot-label';
    label.textContent = def.label;
    dot.appendChild(label);
    overlay.appendChild(dot);
    dots.set(def.id, dot);
  }

  let active = false;
  let rafId = 0;
  let drag: { id: RigHandleId; startSkin: CatSkinConfig; startX: number; startY: number } | null = null;

  const syncReadouts = (): void => {
    const skin = getSkin();
    for (const [id, node] of readouts) node.textContent = rigHandleReadout(id, skin);
  };

  const tick = (): void => {
    rafId = requestAnimationFrame(tick);
    if (!active) return;
    const is3d = getRenderMode?.() === '3d';
    // 3D 下 2D canvas 是 hidden 的，不能用它判定是否显示手柄。
    const show = is3d || !canvas.hidden;
    overlay.hidden = !show;
    if (!show) return;
    const screenAnchors = is3d ? getRigAnchorsScreen?.() : undefined;
    const use3d = Boolean(screenAnchors);
    const anchors: Array<{ id: RigHandleId; x: number; y: number }> = use3d
      ? screenAnchors ?? []
      : engine.getRigAnchorsLogical();
    const activeCanvas = (use3d ? getAnchorCanvas?.() : null) ?? canvas;
    const canvasRect = activeCanvas.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();
    const offX = canvasRect.left - frameRect.left;
    const offY = canvasRect.top - frameRect.top;
    for (const anchor of anchors) {
      const dot = dots.get(anchor.id);
      if (!dot) continue;
      const pt = use3d ? { x: anchor.x, y: anchor.y } : engine.logicalToCssPoint(anchor.x, anchor.y);
      if (!pt) {
        dot.hidden = true;
        continue;
      }
      dot.hidden = false;
      dot.style.transform = `translate(${offX + pt.x}px, ${offY + pt.y}px) translate(-50%, -50%)`;
    }
  };

  for (const def of RIG_HANDLES) {
    const dot = dots.get(def.id);
    if (!dot) continue;
    dot.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // 位移按屏幕 CSS 像素算，画布缩放不影响手感
      const started = { id: def.id, startSkin: cloneSkin(getSkin()), startX: event.clientX, startY: event.clientY };
      drag = started;
      overlay.classList.add('is-dragging');
      dot.classList.add('is-dragging');
      try {
        dot.setPointerCapture(event.pointerId);
      } catch {
        // 合成事件可能没有 pointerId；window 上的监听照样能收到移动
      }

      // 监听挂到 window：指针滑出小圆点、或 capture 没生效时也能继续拖
      const onMove = (moveEvent: PointerEvent): void => {
        if (!drag || drag.id !== started.id) return;
        onChange(
          rigDragToShape(started.id, started.startSkin, {
            dx: moveEvent.clientX - started.startX,
            dy: moveEvent.clientY - started.startY,
          }),
        );
        syncReadouts();
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (!drag) return;
        drag = null;
        overlay.classList.remove('is-dragging');
        dot.classList.remove('is-dragging');
        onCommit();
        refresh();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  // ---- 三视图（离屏引擎截帧） ----
  let viewEngine: KeyShibaEngine | null = null;
  let viewSource: HTMLCanvasElement | null = null;
  let rendering = false;
  let viewDirty = false;
  let refreshTimer = 0;

  const ensureViewEngine = (): KeyShibaEngine | null => {
    if (viewEngine) return viewEngine;
    const source = document.createElement('canvas');
    source.width = 420;
    source.height = 440;
    try {
      viewEngine = new KeyShibaEngine(source, { embedded: true, allowDeepSleepFreeze: false });
    } catch (error) {
      console.error('workshop: rig view engine failed', error);
      return null;
    }
    viewSource = source;
    return viewEngine;
  };

  const renderViews = async (): Promise<void> => {
    if (!active) {
      viewDirty = true;
      return;
    }
    if (rendering) {
      viewDirty = true;
      return;
    }
    const view = ensureViewEngine();
    const source = viewSource;
    if (!view || !source) return;
    rendering = true;
    try {
      view.setCatAppearance('black', getSkin());
      view.setPartTextures(getPartTextures());
      for (let i = 0; i < TURNS.length; i += 1) {
        view.setTurnPreview(TURNS[i]);
        view.resize();
        view.start();
        await nextFrame();
        await nextFrame();
        view.stop();
        const ctx = viewCanvases[i].getContext('2d');
        if (!ctx) continue;
        ctx.clearRect(0, 0, VIEW_W, VIEW_H);
        ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, VIEW_W, VIEW_H);
      }
    } finally {
      rendering = false;
      if (viewDirty) {
        viewDirty = false;
        void renderViews();
      }
    }
  };

  function refresh(): void {
    syncReadouts();
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      void renderViews();
    }, 220);
  }

  const setActive = (next: boolean): void => {
    active = next;
    overlay.hidden = !next;
    if (next) {
      if (!rafId) rafId = requestAnimationFrame(tick);
      syncReadouts();
      void renderViews();
      return;
    }
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    window.clearTimeout(refreshTimer);
  };

  const destroy = (): void => {
    setActive(false);
    overlay.remove();
    viewEngine?.stop();
    viewEngine = null;
    viewSource = null;
  };

  return { root, setActive, refresh, destroy };
}
