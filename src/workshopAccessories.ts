import type { KeyShibaEngine } from './catEngine';
import type { AccessoryAnchor, AccessoryEntry } from './accessoryCatalog';
import { STICKER_BASE_SIZE, stickerEntry, stickerVisual } from './accessoryArt';
import type { PetAccessory } from './kspet';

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

export class AccessoryLayer {
  private readonly layer: HTMLDivElement;
  private readonly views = new Map<string, HTMLImageElement>();
  private items: PetAccessory[] = [];
  private raf = 0;
  private lastPaint = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly engine: KeyShibaEngine,
    private readonly onChange: () => void,
  ) {
    this.layer = document.createElement('div');
    this.layer.className = 'ws-sticker-layer';
    this.container.appendChild(this.layer);
    this.raf = requestAnimationFrame(this.tick);
  }

  getItems(): PetAccessory[] {
    return this.items.map((item) => ({ ...item }));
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
    this.items.push({
      id: entry.id,
      anchor: entry.anchor,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      rotation: 0,
    });
    this.syncViews();
    this.paint();
    this.onChange();
  }

  remove(id: string): void {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length === before) return;
    this.syncViews();
    this.paint();
    this.onChange();
  }

  clear(): void {
    if (!this.items.length) return;
    this.items = [];
    this.syncViews();
    this.paint();
    this.onChange();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.layer.remove();
  }

  private syncViews(): void {
    for (const [id, node] of this.views) {
      if (!this.items.some((item) => item.id === id)) {
        node.remove();
        this.views.delete(id);
      }
    }
    for (const item of this.items) {
      if (this.views.has(item.id)) continue;
      const entry = stickerEntry(item.id);
      if (!entry) continue;
      const img = document.createElement('img');
      img.className = 'ws-sticker';
      img.alt = entry.title;
      img.draggable = false;
      img.crossOrigin = 'anonymous';
      img.src = entry.sourceUrl;
      img.dataset.id = item.id;
      img.addEventListener('error', () => {
        img.classList.add('is-missing');
        this.onChange();
      });
      img.addEventListener('pointerdown', (event) => this.beginDrag(event, item.id));
      img.addEventListener('dblclick', () => this.remove(item.id));
      img.addEventListener(
        'wheel',
        (event) => {
          event.preventDefault();
          const target = this.items.find((candidate) => candidate.id === item.id);
          if (!target) return;
          target.scale = Math.min(4, Math.max(0.05, target.scale * Math.exp(-event.deltaY * 0.001)));
          this.onChange();
        },
        { passive: false },
      );
      this.views.set(item.id, img);
      this.layer.appendChild(img);
    }
  }

  private beginDrag(event: PointerEvent, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    const img = this.views.get(id);
    const item = this.items.find((candidate) => candidate.id === id);
    if (!img || !item) return;
    const rect = this.container.getBoundingClientRect();
    const size = this.engine.getLogicalSize();
    const ratio = rect.width / Math.max(1, size.w);
    const startX = event.clientX;
    const startY = event.clientY;
    const baseX = item.offsetX;
    const baseY = item.offsetY;
    img.setPointerCapture(event.pointerId);
    img.classList.add('is-dragging');

    const move = (moveEvent: PointerEvent) => {
      item.offsetX = Math.max(-120, Math.min(120, baseX + (moveEvent.clientX - startX) / ratio));
      item.offsetY = Math.max(-120, Math.min(120, baseY + (moveEvent.clientY - startY) / ratio));
      this.paint();
    };
    const up = () => {
      img.classList.remove('is-dragging');
      img.removeEventListener('pointermove', move);
      img.removeEventListener('pointerup', up);
      img.removeEventListener('pointercancel', up);
      item.offsetX = Math.round(item.offsetX);
      item.offsetY = Math.round(item.offsetY);
      this.onChange();
    };
    img.addEventListener('pointermove', move);
    img.addEventListener('pointerup', up);
    img.addEventListener('pointercancel', up);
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

  private paint(): void {
    const rect = this.container.getBoundingClientRect();
    const size = this.engine.getLogicalSize();
    const ratio = rect.width / Math.max(1, size.w);
    for (const item of this.items) {
      const img = this.views.get(item.id);
      const visual = stickerVisual(item);
      if (!img || !visual.entry) continue;
      const anchor = this.anchorPoint(item);
      if (!anchor) continue;
      const point = this.engine.logicalToCssPoint(
        anchor.x + visual.offsetX,
        anchor.y + visual.offsetY,
      );
      if (!point) continue;
      const width = BASE_SIZE[visual.anchor] * visual.scale * ratio;
      img.style.width = `${Math.max(8, width)}px`;
      img.style.left = `${point.x}px`;
      img.style.top = `${point.y}px`;
      img.style.transform = `translate(-50%, -50%) rotate(${visual.rotation}deg)`;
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
