import type { KeyShibaEngine } from './catEngine';
import type { AccessoryAnchor, AccessoryEntry } from './accessoryCatalog';
import { STICKER_BASE_SIZE, ensureStickerPngs, stickerEntry, stickerVisual } from './accessoryArt';
import { ACCESSORY_OFFSET_LIMIT, type PetAccessory } from './kspet';

/**
 * DOM overlay that keeps worn accessories glued to the live cat.
 *
 * Positions come from `KeyShibaEngine.getCatHitZonesLogical()` every frame, so stickers follow
 * breathing, head tilt and tail sway without touching the renderer itself. Artwork is loaded from
 * the accessory's original URL (never bundled) and only referenced by id in exported files.
 */

const BASE_SIZE: Record<AccessoryAnchor, number> = STICKER_BASE_SIZE;

export function accessoryById(id: string): AccessoryEntry | undefined {
  return stickerEntry(id);
}

interface StickerView {
  box: HTMLDivElement;
  img: HTMLImageElement;
}

interface AccessoryPoint {
  x: number;
  y: number;
  /** 1 个饰品逻辑像素在当前镜头下占多少 CSS 像素。 */
  pxPerLogical: number;
}

interface StagePointBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface AccessoryOffsetBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * 3D 模式下由引擎把 WebGL 精灵投到屏幕坐标，DOM 交互层只负责选中框与拖拽手柄；
 * 2D 不传这个 adapter，继续用逻辑坐标换算。WebGL 精灵仍是可见的饰品本体。
 */
export interface AccessoryScreenAdapter {
  pointFor(item: PetAccessory): AccessoryPoint | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampOffset(value: number): number {
  return clamp(value, -ACCESSORY_OFFSET_LIMIT, ACCESSORY_OFFSET_LIMIT);
}

export class AccessoryLayer {
  private readonly layer: HTMLDivElement;
  private readonly views = new Map<string, StickerView>();
  private items: PetAccessory[] = [];
  private selectedId: string | null = null;
  private screenAdapter: AccessoryScreenAdapter | null = null;
  private raf = 0;
  private lastPaint = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly engine: KeyShibaEngine,
    private readonly onChange: () => void,
    private readonly onSelect?: (id: string) => void,
    /** 拖拽过程中的实时预览同步（3D 需要把新偏移推给 WebGL 精灵）。 */
    private readonly onLiveChange?: () => void,
  ) {
    this.layer = document.createElement('div');
    this.layer.className = 'ws-sticker-layer';
    this.container.appendChild(this.layer);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** CSS 像素 / 逻辑像素：必须和引擎的 0.86 letterbox 一致，否则饰品会偏离指针且绘制偏大。 */
  private cssPerLogical(): number {
    const t = this.engine.getLogicalViewportTransform();
    return t.uniformScale / Math.max(0.0001, t.dpr);
  }

  /** 3D 用当前饰品自己的投影比例，2D 用 letterbox 比例；比例必须跟着饰品走，不能共享。 */
  private pointFor(item: PetAccessory): AccessoryPoint | null {
    const projected = this.screenAdapter?.pointFor(item);
    if (projected) return projected;
    const visual = stickerVisual(item);
    const anchor = this.anchorPoint(item);
    if (!anchor) return null;
    const point = this.engine.logicalToCssPoint(anchor.x + visual.offsetX, anchor.y + visual.offsetY);
    return point ? { ...point, pxPerLogical: Math.max(0.01, this.cssPerLogical()) } : null;
  }

  /** 允许饰品中心走到预览框边缘，但整张贴纸仍留在可见预览区内。 */
  private stageBounds(item: PetAccessory, view: StickerView, ratio: number): StagePointBounds | null {
    const rect = this.container.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return null;
    const visual = stickerVisual(item);
    const width = Math.max(8, BASE_SIZE[visual.anchor] * visual.scale * ratio);
    const aspect = view.img.naturalWidth > 0 ? view.img.naturalHeight / view.img.naturalWidth : 1;
    const height = width * clamp(aspect, 0.2, 5);
    const rad = (visual.rotation * Math.PI) / 180;
    const halfW = Math.min(
      rect.width / 2,
      (Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))) / 2,
    );
    const halfH = Math.min(
      rect.height / 2,
      (Math.abs(width * Math.sin(rad)) + Math.abs(height * Math.cos(rad))) / 2,
    );
    return {
      minX: halfW,
      maxX: Math.max(halfW, rect.width - halfW),
      minY: halfH,
      maxY: Math.max(halfH, rect.height - halfH),
    };
  }

  private clampPoint(point: { x: number; y: number }, bounds: StagePointBounds | null): { x: number; y: number } {
    if (!bounds) return point;
    return {
      x: clamp(point.x, bounds.minX, bounds.maxX),
      y: clamp(point.y, bounds.minY, bounds.maxY),
    };
  }

  /** 目标屏幕点 → 受预览区约束的饰品偏移；返回实际落点供 DOM 覆盖层立即跟随。 */
  private offsetsForPoint(
    item: PetAccessory,
    view: StickerView,
    base: { point: AccessoryPoint; offsetX: number; offsetY: number },
    target: { x: number; y: number },
  ): { x: number; y: number; point: { x: number; y: number } } {
    const point = this.clampPoint(target, this.stageBounds(item, view, base.point.pxPerLogical));
    const ratio = Math.max(0.01, base.point.pxPerLogical);
    return {
      x: clampOffset(base.offsetX + (point.x - base.point.x) / ratio),
      y: clampOffset(base.offsetY + (point.y - base.point.y) / ratio),
      point,
    };
  }

  /** 编辑面板滑杆范围：按当前预览区换算，不再卡在 ±120。 */
  getOffsetBounds(id: string): AccessoryOffsetBounds | null {
    const item = this.items.find((candidate) => candidate.id === id);
    const view = this.views.get(id);
    if (!item || !view) return null;
    const point = this.pointFor(item);
    if (!point) return null;
    const bounds = this.stageBounds(item, view, point.pxPerLogical);
    if (!bounds) return null;
    const ratio = Math.max(0.01, point.pxPerLogical);
    return {
      minX: clampOffset(item.offsetX + (bounds.minX - point.x) / ratio),
      maxX: clampOffset(item.offsetX + (bounds.maxX - point.x) / ratio),
      minY: clampOffset(item.offsetY + (bounds.minY - point.y) / ratio),
      maxY: clampOffset(item.offsetY + (bounds.maxY - point.y) / ratio),
    };
  }

  /** 切换到 3D 时挂投影 adapter；回到 2D 传 null 恢复逻辑坐标。 */
  setScreenAdapter(adapter: AccessoryScreenAdapter | null): void {
    this.screenAdapter = adapter;
    this.layer.classList.toggle('is-3d', Boolean(adapter));
    this.paint();
  }

  getItems(): PetAccessory[] {
    return this.items.map((item) => ({ ...item }));
  }

  get(id: string): PetAccessory | undefined {
    const item = this.items.find((candidate) => candidate.id === id);
    return item ? { ...item } : undefined;
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.paint();
  }

  isWorn(id: string): boolean {
    return this.items.some((item) => item.id === id);
  }

  set(items: PetAccessory[]): void {
    this.items = items.slice(0, 8).map((item) => ({ ...item }));
    this.syncViews();
    this.paint();
  }

  toggle(entry: AccessoryEntry): boolean {
    if (this.isWorn(entry.id)) {
      this.remove(entry.id);
      return false;
    }
    this.add(entry);
    return true;
  }

  add(entry: AccessoryEntry): void {
    if (this.isWorn(entry.id) || this.items.length >= 8) return;
    // 自制饰品：图就是图鉴条目里的 data URL，顺手把 PNG 存进佩戴项，导出 .kspet 才自带图。
    const embedded = entry.sourceUrl.startsWith('data:image/png;base64,')
      ? entry.sourceUrl.slice(entry.sourceUrl.indexOf(',') + 1)
      : '';
    this.items.push({
      id: entry.id,
      anchor: entry.anchor,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      rotation: 0,
      ...(embedded ? { png: embedded, title: entry.title } : {}),
    });
    this.syncViews();
    this.paint();
    this.onChange();
  }

  remove(id: string): void {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.selectedId === id) this.selectedId = null;
    if (this.items.length === before) return;
    this.syncViews();
    this.paint();
    this.onChange();
  }

  clear(): void {
    if (!this.items.length) return;
    this.items = [];
    this.selectedId = null;
    this.syncViews();
    this.paint();
    this.onChange();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.layer.remove();
  }

  /** 编辑面板改位置/大小/旋转：只重绘，不推历史（由面板在松手时 commit）。 */
  update(id: string, patch: Partial<Pick<PetAccessory, 'offsetX' | 'offsetY' | 'scale' | 'rotation'>>): void {
    const item = this.items.find((candidate) => candidate.id === id);
    if (!item) return;
    const view = this.views.get(id);
    const point = view ? this.pointFor(item) : null;
    if (view && point && (patch.offsetX !== undefined || patch.offsetY !== undefined)) {
      const next = this.offsetsForPoint(
        item,
        view,
        { point, offsetX: item.offsetX, offsetY: item.offsetY },
        {
          x: point.x + ((patch.offsetX ?? item.offsetX) - item.offsetX) * point.pxPerLogical,
          y: point.y + ((patch.offsetY ?? item.offsetY) - item.offsetY) * point.pxPerLogical,
        },
      );
      if (patch.offsetX !== undefined) item.offsetX = next.x;
      if (patch.offsetY !== undefined) item.offsetY = next.y;
    } else {
      if (patch.offsetX !== undefined) item.offsetX = clampOffset(patch.offsetX);
      if (patch.offsetY !== undefined) item.offsetY = clampOffset(patch.offsetY);
    }
    if (patch.scale !== undefined) item.scale = Math.max(0.05, Math.min(4, patch.scale));
    if (patch.rotation !== undefined) item.rotation = Math.max(-180, Math.min(180, patch.rotation));
    this.paint();
  }

  private syncViews(): void {
    ensureStickerPngs(this.items);
    for (const [id, view] of this.views) {
      if (!this.items.some((item) => item.id === id)) {
        view.box.remove();
        this.views.delete(id);
      }
    }
    for (const item of this.items) {
      if (this.views.has(item.id)) continue;
      const entry = stickerEntry(item.id);
      if (!entry) continue;

      const box = document.createElement('div');
      box.className = 'ws-sticker-box';
      box.dataset.id = item.id;

      const img = document.createElement('img');
      img.className = 'ws-sticker';
      img.alt = entry.title;
      img.draggable = false;
      img.crossOrigin = 'anonymous';
      img.src = entry.sourceUrl;

      const rotate = document.createElement('span');
      rotate.className = 'ws-sticker-handle is-rotate';
      rotate.title = '拖动旋转';

      const scale = document.createElement('span');
      scale.className = 'ws-sticker-handle is-scale';
      scale.title = '拖动缩放';

      box.append(img, rotate, scale);

      img.addEventListener('error', () => {
        img.classList.add('is-missing');
        this.onChange();
      });
      img.addEventListener('pointerdown', (event) => this.beginDrag(event, item.id));
      img.addEventListener('click', () => this.onSelect?.(item.id));
      img.addEventListener('dblclick', () => this.remove(item.id));
      img.addEventListener(
        'wheel',
        (event) => {
          event.preventDefault();
          const target = this.items.find((candidate) => candidate.id === item.id);
          if (!target) return;
          target.scale = Math.min(4, Math.max(0.05, target.scale * Math.exp(-event.deltaY * 0.001)));
          this.paint();
          this.onChange();
        },
        { passive: false },
      );

      rotate.addEventListener('pointerdown', (event) => this.beginRotate(event, item.id));
      scale.addEventListener('pointerdown', (event) => this.beginScale(event, item.id));

      this.views.set(item.id, { box, img });
      this.layer.appendChild(box);
    }
  }

  private beginDrag(event: PointerEvent, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.onSelect?.(id);
    const view = this.views.get(id);
    const item = this.items.find((candidate) => candidate.id === id);
    if (!view || !item) return;
    const startPoint = this.pointFor(item);
    if (!startPoint) return;
    const ratio = Math.max(0.01, startPoint.pxPerLogical);
    const startX = event.clientX;
    const startY = event.clientY;
    const baseX = item.offsetX;
    const baseY = item.offsetY;
    const base = { point: startPoint, offsetX: baseX, offsetY: baseY };
    const img = view.img;
    try {
      img.setPointerCapture(event.pointerId);
    } catch {
      /* 合成事件下 capture 会抛，靠 window 监听兜底 */
    }
    img.classList.add('is-dragging');

    const move = (moveEvent: PointerEvent) => {
      const next = this.offsetsForPoint(item, view, base, {
        x: startPoint.x + (moveEvent.clientX - startX),
        y: startPoint.y + (moveEvent.clientY - startY),
      });
      item.offsetX = next.x;
      item.offsetY = next.y;
      this.paintView(item, view, next.point, ratio);
      this.onLiveChange?.();
    };
    const up = () => {
      img.classList.remove('is-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      item.offsetX = Math.round(item.offsetX);
      item.offsetY = Math.round(item.offsetY);
      this.paint();
      this.onChange();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private beginRotate(event: PointerEvent, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    const item = this.items.find((candidate) => candidate.id === id);
    const center = item ? this.centerClient(item) : null;
    if (!item || !center) return;
    const start = Math.atan2(event.clientY - center.y, event.clientX - center.x);
    const entryRotation = stickerVisual(item).rotation - item.rotation;
    const move = (moveEvent: PointerEvent) => {
      const angle = Math.atan2(moveEvent.clientY - center.y, moveEvent.clientX - center.x);
      const deg = entryRotation + ((angle - start) * 180) / Math.PI;
      item.rotation = this.clampRotation(((deg + 180) % 360 + 360) % 360 - 180 - entryRotation);
      this.paint();
      this.onLiveChange?.();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      item.rotation = Math.round(item.rotation);
      this.paint();
      this.onChange();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private beginScale(event: PointerEvent, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    const item = this.items.find((candidate) => candidate.id === id);
    const center = item ? this.centerClient(item) : null;
    if (!item || !center) return;
    const startDist = Math.max(6, Math.hypot(event.clientX - center.x, event.clientY - center.y));
    const baseScale = item.scale;
    const move = (moveEvent: PointerEvent) => {
      const dist = Math.hypot(moveEvent.clientX - center.x, moveEvent.clientY - center.y);
      item.scale = Math.min(4, Math.max(0.05, (baseScale * dist) / startDist));
      this.paint();
      this.onLiveChange?.();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      item.scale = Math.round(item.scale * 100) / 100;
      this.paint();
      this.onChange();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  private clampRotation(deg: number): number {
    return Math.max(-180, Math.min(180, deg));
  }

  /** 贴纸中心的屏幕坐标（手柄旋转/缩放都围着它转）。 */
  private centerClient(item: PetAccessory): { x: number; y: number } | null {
    const point = this.pointFor(item);
    if (!point) return null;
    const rect = this.container.getBoundingClientRect();
    return { x: rect.left + point.x, y: rect.top + point.y };
  }

  private anchorPoint(item: PetAccessory): { x: number; y: number } | null {
    const zones = this.engine.getCatHitZonesLogical();
    const head = zones.head;
    switch (item.anchor) {
      case 'headTop':
        return { x: head.x, y: head.y - head.ry * 0.72 };
      case 'face':
        return { x: head.x, y: head.y + head.ry * 0.1 };
      case 'neck':
        return { x: head.x, y: head.y + head.ry * 0.8 };
      case 'tailTip': {
        const tip = zones.tailPts[zones.tailPts.length - 1];
        return tip ? { x: tip.x, y: tip.y } : { x: head.x, y: head.y + head.ry };
      }
      default:
        return null;
    }
  }

  private paintView(
    item: PetAccessory,
    view: StickerView,
    point: { x: number; y: number },
    ratio: number,
  ): void {
    const visual = stickerVisual(item);
    const width = Math.max(8, BASE_SIZE[visual.anchor] * visual.scale * Math.max(0.01, ratio));
    view.box.classList.toggle('is-selected', item.id === this.selectedId);
    view.box.style.width = `${width}px`;
    view.box.style.left = `${point.x}px`;
    view.box.style.top = `${point.y}px`;
    view.box.style.transform = `translate(-50%, -50%) rotate(${visual.rotation}deg)`;
  }

  private paint(): void {
    for (const item of this.items) {
      const view = this.views.get(item.id);
      if (!view || !stickerVisual(item).entry) continue;
      const point = this.pointFor(item);
      if (!point) continue;
      this.paintView(item, view, point, point.pxPerLogical);
    }
  }

  private readonly tick = (now: number): void => {
    if (now - this.lastPaint > 33) {
      this.lastPaint = now;
      this.paint();
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}
