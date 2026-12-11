import {
  PART_TEXTURE_KEYS,
  PART_TEXTURE_SPECS,
  clamp,
  parseHexColor,
  sanitizeKurocatForExport,
} from './kurocatSpec.ts';
import type { CatSkinConfig } from './catSkins.ts';
import type { KurocatRaw } from './kurocatSpec.ts';
import { paintPartLook } from './partLook.ts';

/**
 * 透明像素图层引擎（`.kurocat` 的 `pixel-layers.js` 逻辑移植，MIT）。
 *
 * 纯数据 + Canvas 合成逻辑，不依赖渲染器：每个部位一张 384×384 / 256×256 / 128×128 的合成图，
 * 图层支持混合模式、剪贴蒙版、Alpha 锁，撤销按部位快照（55 步），工程落在 IndexedDB。
 */

export const PIXEL_BLEND_MODES = [
  { id: 'normal', label: '正常', op: 'source-over' },
  { id: 'multiply', label: '正片叠底', op: 'multiply' },
  { id: 'screen', label: '滤色', op: 'screen' },
  { id: 'overlay', label: '叠加', op: 'overlay' },
] as const;

export type PixelBlendMode = (typeof PIXEL_BLEND_MODES)[number]['id'];

export const MAX_LAYERS = 24;
export const MAX_HISTORY = 55;
export const PROJECT_DB_NAME = 'KeyShibaWorkshopDB_v1';
export const PROJECT_DB_STORE = 'projects';
export const PROJECT_DB_KEY = 'current';
export const PROJECT_FORMAT = 1;
export const PROJECT_SAVE_DEBOUNCE_MS = 650;

export type PartTexKey = (typeof PART_TEXTURE_KEYS)[number];

export interface PixelLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: PixelBlendMode;
  clipToBelow: boolean;
  alphaLock: boolean;
  canvas: HTMLCanvasElement;
}

export interface PixelPart {
  texKey: PartTexKey;
  width: number;
  height: number;
  layers: PixelLayer[];
  activeLayerId: string | null;
  compositeCanvas: HTMLCanvasElement;
  rev: number;
  /** 用户是否真的在这个部位动过笔（自动铺的底色不算），渲染层只贴动过的部位。 */
  painted?: boolean;
}

export interface PartPoint {
  x: number;
  y: number;
}

export interface SerializedLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: PixelBlendMode;
  clipToBelow: boolean;
  alphaLock: boolean;
  png: string | null;
}

export interface SerializedPart {
  activeLayerId: string | null;
  layers: SerializedLayer[];
  painted?: boolean;
}

export interface SerializedProject {
  projectFormat: typeof PROJECT_FORMAT;
  savedAt: number;
  skin: Record<string, unknown> | null;
  options: PixelTextureOptions;
  parts: Record<string, SerializedPart>;
}

export interface PixelTextureOptions {
  hideDefaultPupil: boolean;
  hideDefaultNose: boolean;
  hideDefaultMouth: boolean;
}

export type CreateCanvas = (width: number, height: number) => HTMLCanvasElement;

interface LayerSnapshot {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: PixelBlendMode;
  clipToBelow: boolean;
  alphaLock: boolean;
  imageData: ImageData;
}

export interface PartSnapshot {
  texKey: PartTexKey;
  activeLayerId: string | null;
  layers: LayerSnapshot[];
}

/** 浮动内容：导入的图片或从图层里剪出的选区，提交前不写进图层。 */
export interface FloatingTransform {
  texKey: PartTexKey;
  layerId: string;
  kind: 'import' | 'selection';
  preSnap: PartSnapshot[];
  srcCanvas: HTMLCanvasElement;
  w: number;
  h: number;
  cx: number;
  cy: number;
  scaleX: number;
  scaleY: number;
  rot: number;
}

interface HistoryEntry {
  label: string;
  snaps: PartSnapshot[];
  options: PixelTextureOptions;
}

export type PixelChangeKind =
  | 'layers'
  | 'paint'
  | 'commit'
  | 'selection'
  | 'layer-select'
  | 'options'
  | 'undo'
  | 'redo'
  | 'reset'
  | 'restore';

export type BrushToolId = 'pen' | 'calligraphy' | 'soft' | 'airbrush' | 'smudge' | 'eraser';

export interface BrushOptions {
  tool?: BrushToolId;
  /** 画笔颜色，支持 #rrggbb / #rrggbbaa / rgba()。 */
  color?: string;
  /** 直径（部位坐标）。 */
  size?: number;
  alpha?: number;
  /** 左右对称：以贴图竖直中线镜像再盖一次。 */
  mirror?: boolean;
}

export interface BrushSession {
  texKey: PartTexKey;
  layerId: string;
  tool: BrushToolId;
  rgba: [number, number, number, number];
  radiusPx: number;
  mirror: boolean;
  smudgeCarry: number[] | null;
  lastTexPt: PartPoint;
  lastTime: number;
  pts: PartPoint[];
  dirty: boolean;
  before: PartSnapshot[];
}

let idSeq = 1;

function nextLayerId(): string {
  idSeq += 1;
  return `pl_${idSeq}_${Date.now().toString(36)}`;
}

function defaultCreateCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function blendOpOf(mode: string): GlobalCompositeOperation {
  const hit = PIXEL_BLEND_MODES.find((item) => item.id === mode);
  return (hit?.op ?? 'source-over') as GlobalCompositeOperation;
}

export function isPixelBlendMode(value: unknown): value is PixelBlendMode {
  return PIXEL_BLEND_MODES.some((item) => item.id === value);
}

/** 部位坐标 → 贴图像素。 */
export function partToTex(texKey: PartTexKey, point: PartPoint): PartPoint {
  const spec = PART_TEXTURE_SPECS[texKey];
  if (!spec) return { x: 0, y: 0 };
  return {
    x: ((point.x - spec.x0) / (spec.x1 - spec.x0)) * spec.width,
    y: ((point.y - spec.y0) / (spec.y1 - spec.y0)) * spec.height,
  };
}

/** 贴图像素 → 部位坐标。 */
export function texToPart(texKey: PartTexKey, x: number, y: number): PartPoint {
  const spec = PART_TEXTURE_SPECS[texKey];
  if (!spec) return { x: 0, y: 0 };
  return {
    x: spec.x0 + (x / spec.width) * (spec.x1 - spec.x0),
    y: spec.y0 + (y / spec.height) * (spec.y1 - spec.y0),
  };
}

/** 部位坐标里的笔刷半径 → 贴图像素半径（取 x/y 缩放均值）。 */
export function partRadiusToTexPx(texKey: PartTexKey, partRadius: number): number {
  const spec = PART_TEXTURE_SPECS[texKey];
  if (!spec) return Math.max(1, partRadius * 2);
  const scaleX = spec.width / (spec.x1 - spec.x0);
  const scaleY = spec.height / (spec.y1 - spec.y0);
  return Math.max(0.7, partRadius * (scaleX + scaleY) * 0.5);
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** `#rrggbb` / `#rrggbbaa` / `rgb()` / `rgba()` → [r, g, b, a]（0..255）。 */
export function cssToRgba(css: unknown, alphaMul = 1): [number, number, number, number] {
  const raw = typeof css === 'string' ? css.trim() : '';
  const rgba = parseHexColor(raw);
  if (rgba) {
    return [
      Math.round(clamp(rgba.r, 0, 1) * 255),
      Math.round(clamp(rgba.g, 0, 1) * 255),
      Math.round(clamp(rgba.b, 0, 1) * 255),
      Math.round(clamp(rgba.a * alphaMul, 0, 1) * 255),
    ];
  }
  const match = raw.match(/^rgba?\(([^)]*)\)$/i);
  if (match) {
    const chunks = match[1].split(/[,/\s]+/).map((chunk) => chunk.trim()).filter(Boolean);
    const channel = (chunk: string | undefined): number => {
      if (!chunk) return 0;
      const value = chunk.endsWith('%') ? (parseFloat(chunk) / 100) * 255 : parseFloat(chunk);
      return Number.isFinite(value) ? Math.round(clamp(value, 0, 255)) : 0;
    };
    const alphaChunk = chunks[3];
    let alpha = 1;
    if (alphaChunk !== undefined) {
      const value = alphaChunk.endsWith('%') ? parseFloat(alphaChunk) / 100 : parseFloat(alphaChunk);
      if (Number.isFinite(value)) alpha = value;
    }
    return [channel(chunks[0]), channel(chunks[1]), channel(chunks[2]), Math.round(clamp(alpha * alphaMul, 0, 1) * 255)];
  }
  return [0, 0, 0, Math.round(clamp(alphaMul, 0, 1) * 255)];
}

/** 把单个笔点盖到图层上（pen/calligraphy 实心，soft/eraser 径向渐变，airbrush 随机点簇，smudge 半透明晕染）。 */
export function stampDab(
  ctx: CanvasRenderingContext2D,
  tool: BrushToolId,
  px: number,
  py: number,
  radiusPx: number,
  rgba: [number, number, number, number],
  smudgeCarry: number[] | null = null,
): void {
  const source = smudgeCarry ?? rgba;
  const r = source[0];
  const g = source[1];
  const b = source[2];
  const a = clamp(source[3] / 255, 0, 1);
  const solid = `rgba(${r},${g},${b},${a.toFixed(4)})`;

  if (tool === 'pen' || tool === 'calligraphy') {
    ctx.fillStyle = solid;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.5, radiusPx), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (tool === 'soft' || tool === 'eraser') {
    const grad = ctx.createRadialGradient(px, py, Math.max(0.1, radiusPx * 0.15), px, py, Math.max(0.5, radiusPx));
    const edgeAlpha = tool === 'eraser' ? a : a * 0.48;
    grad.addColorStop(0, solid);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},${edgeAlpha.toFixed(4)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.5, radiusPx), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (tool === 'airbrush') {
    const count = Math.max(4, Math.round(radiusPx * 1.1));
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.pow(Math.random(), 0.72) * radiusPx;
      const dotR = Math.max(0.6, radiusPx * (0.08 + Math.random() * 0.16));
      ctx.fillStyle = `rgba(${r},${g},${b},${(a * (0.14 + Math.random() * 0.24)).toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(px + Math.cos(angle) * dist, py + Math.sin(angle) * dist, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  const grad = ctx.createRadialGradient(px, py, 0, px, py, Math.max(0.5, radiusPx));
  grad.addColorStop(0, `rgba(${r},${g},${b},${(a * 0.52).toFixed(4)})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(0.5, radiusPx), 0, Math.PI * 2);
  ctx.fill();
}

export class PixelLayerEngine {
  private readonly createCanvas: CreateCanvas;
  private readonly parts = new Map<PartTexKey, PixelPart>();
  private readonly liveCanvasMap: Partial<Record<PartTexKey, HTMLCanvasElement | null>> = {};
  private readonly liveRevMap: Partial<Record<PartTexKey, number>> = {};
  private readonly undoStack: HistoryEntry[] = [];
  private readonly redoStack: HistoryEntry[] = [];
  private readonly listeners: ((kind: PixelChangeKind) => void)[] = [];
  private readonly scratch = new Map<string, HTMLCanvasElement>();
  private options: PixelTextureOptions = {
    hideDefaultPupil: false,
    hideDefaultNose: true,
    hideDefaultMouth: true,
  };
  private saveTimer = 0;
  private skinGetter: (() => Record<string, unknown> | null) | null = null;
  private signature: string | null = null;
  private floating: FloatingTransform | null = null;
  private disposed = false;

  constructor(options?: { createCanvas?: CreateCanvas }) {
    this.createCanvas = options?.createCanvas ?? defaultCreateCanvas;
    for (const key of PART_TEXTURE_KEYS) this.initPart(key);
  }

  // ---------- 基础查询 ----------

  getPart(texKey: PartTexKey): PixelPart | null {
    return this.parts.get(texKey) ?? null;
  }

  getLayers(texKey: PartTexKey): PixelLayer[] {
    return this.parts.get(texKey)?.layers ?? [];
  }

  getActiveLayer(texKey: PartTexKey): PixelLayer | null {
    const part = this.parts.get(texKey);
    if (!part || !part.layers.length) return null;
    const hit = part.layers.find((layer) => layer.id === part.activeLayerId);
    if (hit) return hit;
    const last = part.layers[part.layers.length - 1];
    part.activeLayerId = last.id;
    return last;
  }

  setActiveLayer(texKey: PartTexKey, layerId: string): PixelLayer | null {
    const part = this.parts.get(texKey);
    if (!part) return null;
    const hit = part.layers.find((layer) => layer.id === layerId);
    if (!hit) return this.getActiveLayer(texKey);
    part.activeLayerId = layerId;
    this.emit('layer-select');
    return hit;
  }

  getOptions(): PixelTextureOptions {
    return { ...this.options };
  }

  /** 当前各部位合成图（未动过笔的部位不返回，避免把自动铺的底色当成手绘贴图）。 */
  getLiveTextures(): Partial<Record<PartTexKey, HTMLCanvasElement | null>> {
    const out: Partial<Record<PartTexKey, HTMLCanvasElement | null>> = {};
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (part?.painted) out[key] = this.liveCanvasMap[key] ?? null;
    }
    return out;
  }

  /** 把合成图挂到自定义皮肤对象上，2D/3D 引擎按部位读取。 */
  attachTo(target: { _livePartTextures?: unknown; _livePartTextureRev?: unknown; partTextureOptions?: PixelTextureOptions }): void {
    target._livePartTextures = this.liveCanvasMap;
    target._livePartTextureRev = this.liveRevMap;
    target.partTextureOptions = {
      hideDefaultPupil: this.options.hideDefaultPupil,
      hideDefaultNose: Boolean(this.liveCanvasMap.head) || this.options.hideDefaultNose,
      hideDefaultMouth: Boolean(this.liveCanvasMap.head) || this.options.hideDefaultMouth,
    };
  }

  // ---------- 图层 CRUD ----------

  addLayer(
    texKey: PartTexKey,
    name?: string,
    opts?: { opacity?: number; blendMode?: PixelBlendMode; clipToBelow?: boolean; alphaLock?: boolean; atTop?: boolean },
  ): PixelLayer | null {
    const part = this.parts.get(texKey);
    if (!part || part.layers.length >= MAX_LAYERS) return null;
    this.pushUndo(texKey, '新建图层');
    const blend = opts?.blendMode;
    const layer: PixelLayer = {
      id: nextLayerId(),
      name: (name ?? '').trim().slice(0, 28) || `图层 ${part.layers.length + 1}`,
      visible: true,
      opacity: typeof opts?.opacity === 'number' ? clamp(opts.opacity, 0, 1) : 1,
      blendMode: isPixelBlendMode(blend) ? blend : 'normal',
      clipToBelow: Boolean(opts?.clipToBelow) && part.layers.length > 0,
      alphaLock: Boolean(opts?.alphaLock),
      canvas: this.createCanvas(part.width, part.height),
    };
    const activeIdx = part.layers.findIndex((item) => item.id === part.activeLayerId);
    const insertAt = opts?.atTop || activeIdx < 0 ? part.layers.length : activeIdx + 1;
    part.layers.splice(insertAt, 0, layer);
    part.activeLayerId = layer.id;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return layer;
  }

  deleteLayer(texKey: PartTexKey, layerId: string): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    if (part.layers.length <= 1) {
      return part.layers[0] ? this.clearLayer(texKey, part.layers[0].id) : false;
    }
    const index = part.layers.findIndex((layer) => layer.id === layerId);
    if (index < 0) return false;
    this.pushUndo(texKey, '删除图层');
    part.layers.splice(index, 1);
    if (part.layers[0]) part.layers[0].clipToBelow = false;
    if (part.activeLayerId === layerId) {
      const next = part.layers[Math.min(index, part.layers.length - 1)];
      part.activeLayerId = next ? next.id : null;
    }
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  clearLayer(texKey: PartTexKey, layerId?: string): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    const layer = part.layers.find((item) => item.id === (layerId ?? part.activeLayerId));
    if (!layer) return false;
    this.pushUndo(texKey, '清空图层');
    this.ctxOf(layer.canvas).clearRect(0, 0, part.width, part.height);
    this.recomposite(texKey);
    this.emit('paint');
    this.scheduleSave();
    return true;
  }

  clearPart(texKey: PartTexKey): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    this.pushUndo(texKey, '清空部位');
    const blank = this.makeLayer(part.width, part.height, '图层 1');
    part.layers = [blank];
    part.activeLayerId = blank.id;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  /**
   * 把部位恢复到这只猫本来的样子：丢掉手绘 / 叠色图层，重新烘一层底图。
   * 拆件里的「清空这块 / 清空整组」走这条路，清完看到的还是原猫，而不是一块白板。
   */
  resetPartLook(texKey: PartTexKey, skin: CatSkinConfig): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    this.pushUndo(texKey, '恢复原样');
    const layer = this.makeLayer(part.width, part.height, '皮肤底色');
    paintPartLook(this.ctxOf(layer.canvas), texKey, part.width, part.height, skin);
    part.layers = [layer];
    part.activeLayerId = layer.id;
    part.painted = false;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  renameLayer(texKey: PartTexKey, layerId: string, nextName: string): boolean {
    const layer = this.parts.get(texKey)?.layers.find((item) => item.id === layerId);
    if (!layer) return false;
    const trimmed = nextName.trim().slice(0, 28);
    if (!trimmed || trimmed === layer.name) return false;
    this.pushUndo(texKey, '重命名图层');
    layer.name = trimmed;
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  setLayerProp(
    texKey: PartTexKey,
    layerId: string,
    prop: 'visible' | 'opacity' | 'blendMode' | 'clipToBelow' | 'alphaLock',
    value: unknown,
    skipUndo = false,
  ): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    const index = part.layers.findIndex((item) => item.id === layerId);
    if (index < 0) return false;
    const layer = part.layers[index];
    if (prop === 'clipToBelow' && index === 0 && value) return false;
    if (!skipUndo) this.pushUndo(texKey, '修改图层属性');
    if (prop === 'visible') layer.visible = Boolean(value);
    else if (prop === 'opacity') layer.opacity = clamp(Number(value), 0, 1);
    else if (prop === 'blendMode') layer.blendMode = isPixelBlendMode(value) ? value : 'normal';
    else if (prop === 'clipToBelow') layer.clipToBelow = Boolean(value);
    else layer.alphaLock = Boolean(value);
    this.recomposite(texKey);
    this.emit('layers');
    if (!skipUndo) this.scheduleSave();
    return true;
  }

  moveLayer(texKey: PartTexKey, layerId: string, delta: number): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    const index = part.layers.findIndex((item) => item.id === layerId);
    if (index < 0) return false;
    const target = index + delta;
    if (target < 0 || target >= part.layers.length) return false;
    this.pushUndo(texKey, '调整图层顺序');
    const [item] = part.layers.splice(index, 1);
    part.layers.splice(target, 0, item);
    if (part.layers[0]) part.layers[0].clipToBelow = false;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  mergeLayerDown(texKey: PartTexKey, layerId: string): boolean {
    const part = this.parts.get(texKey);
    if (!part) return false;
    const index = part.layers.findIndex((item) => item.id === layerId);
    if (index <= 0) return false;
    this.pushUndo(texKey, '向下合并');
    const upper = part.layers[index];
    const lower = part.layers[index - 1];
    const ctx = this.ctxOf(lower.canvas);
    if (upper.visible && upper.opacity > 0.001) {
      ctx.save();
      ctx.globalAlpha = clamp(upper.opacity, 0, 1);
      ctx.globalCompositeOperation = upper.clipToBelow ? 'source-atop' : blendOpOf(upper.blendMode);
      ctx.drawImage(upper.canvas, 0, 0);
      ctx.restore();
    }
    part.layers.splice(index, 1);
    part.activeLayerId = lower.id;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  duplicateLayer(texKey: PartTexKey, layerId: string): PixelLayer | null {
    const part = this.parts.get(texKey);
    if (!part || part.layers.length >= MAX_LAYERS) return null;
    const index = part.layers.findIndex((item) => item.id === layerId);
    if (index < 0) return null;
    this.pushUndo(texKey, '复制图层');
    const source = part.layers[index];
    const canvas = this.createCanvas(part.width, part.height);
    this.ctxOf(canvas).drawImage(source.canvas, 0, 0);
    const copy: PixelLayer = {
      ...source,
      id: nextLayerId(),
      name: `${source.name} 副本`.slice(0, 28),
      canvas,
    };
    part.layers.splice(index + 1, 0, copy);
    part.activeLayerId = copy.id;
    this.recomposite(texKey);
    this.emit('layers');
    this.scheduleSave();
    return copy;
  }

  // ---------- 合成 ----------

  recomposite(texKey: PartTexKey): void {
    const part = this.parts.get(texKey);
    if (!part) return;
    const { width, height } = part;
    const out = this.ctxOf(part.compositeCanvas);
    out.clearRect(0, 0, width, height);

    let index = 0;
    while (index < part.layers.length) {
      const base = part.layers[index];
      let end = index + 1;
      while (end < part.layers.length && part.layers[end].clipToBelow) end += 1;

      if (!base.visible || base.opacity <= 0.001) {
        index = end;
        continue;
      }

      const clipped = part.layers.slice(index + 1, end).filter((layer) => layer.visible && layer.opacity > 0.001);
      if (!clipped.length) {
        out.save();
        out.globalAlpha = clamp(base.opacity, 0, 1);
        out.globalCompositeOperation = blendOpOf(base.blendMode);
        out.drawImage(this.layerSource(texKey, base), 0, 0);
        out.restore();
      } else {
        const baseSource = this.layerSource(texKey, base);
        const group = this.scratchCanvas(width, height, 'a');
        const groupCtx = this.ctxOf(group);
        groupCtx.drawImage(baseSource, 0, 0);
        for (const layer of clipped) {
          const temp = this.scratchCanvas(width, height, 'b');
          const tempCtx = this.ctxOf(temp);
          tempCtx.drawImage(group, 0, 0);
          tempCtx.save();
          tempCtx.globalAlpha = clamp(layer.opacity, 0, 1);
          tempCtx.globalCompositeOperation = blendOpOf(layer.blendMode);
          tempCtx.drawImage(this.layerSource(texKey, layer), 0, 0);
          tempCtx.restore();

          groupCtx.clearRect(0, 0, width, height);
          groupCtx.globalCompositeOperation = 'source-over';
          groupCtx.globalAlpha = 1;
          groupCtx.drawImage(temp, 0, 0);
          groupCtx.globalCompositeOperation = 'destination-in';
          groupCtx.drawImage(baseSource, 0, 0);
          groupCtx.globalCompositeOperation = 'source-over';
        }
        out.save();
        out.globalAlpha = clamp(base.opacity, 0, 1);
        out.globalCompositeOperation = blendOpOf(base.blendMode);
        out.drawImage(group, 0, 0);
        out.restore();
      }
      index = end;
    }

    part.rev += 1;
    this.liveRevMap[texKey] = part.rev;
    this.liveCanvasMap[texKey] = this.isCanvasNonEmpty(part.compositeCanvas) ? part.compositeCanvas : null;
  }

  recompositeAll(): void {
    for (const key of PART_TEXTURE_KEYS) this.recomposite(key);
  }

  // ---------- 撤销 / 重做 ----------

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  pushUndo(texKey: PartTexKey | PartTexKey[] | null, label = '编辑'): void {
    const keys = texKey == null ? [] : Array.isArray(texKey) ? texKey : [texKey];
    const snaps = keys.map((key) => this.snapshotPart(key)).filter((snap): snap is PartSnapshot => Boolean(snap));
    this.markPainted(keys);
    this.pushSnapshots(snaps, label);
  }

  private markPainted(keys: PartTexKey[]): void {
    for (const key of keys) {
      const part = this.parts.get(key);
      if (part) part.painted = true;
    }
  }

  isPartPainted(texKey: PartTexKey): boolean {
    return Boolean(this.parts.get(texKey)?.painted);
  }

  /** 用已经拍好的快照入栈（画笔、选区、导入图片这类"落笔前就拍好"的场景）。 */
  pushSnapshots(snaps: PartSnapshot[], label = '编辑', markPainted = true): void {
    if (markPainted) this.markPainted(snaps.map((snap) => snap.texKey));
    this.undoStack.push({ label, snaps, options: { ...this.options } });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    this.redoStack.push({
      label: entry.label,
      snaps: entry.snaps.map((snap) => this.snapshotPart(snap.texKey)).filter((snap): snap is PartSnapshot => Boolean(snap)),
      options: { ...this.options },
    });
    for (const snap of entry.snaps) this.restorePartSnapshot(snap);
    this.options = { ...entry.options };
    this.emit('undo');
    this.scheduleSave();
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    this.undoStack.push({
      label: entry.label,
      snaps: entry.snaps.map((snap) => this.snapshotPart(snap.texKey)).filter((snap): snap is PartSnapshot => Boolean(snap)),
      options: { ...this.options },
    });
    for (const snap of entry.snaps) this.restorePartSnapshot(snap);
    this.options = { ...entry.options };
    this.emit('redo');
    this.scheduleSave();
    return true;
  }

  // ---------- 画笔 / 填色 / 吸管 ----------

  beginBrushStroke(texKey: PartTexKey, partPt: PartPoint, opts: BrushOptions = {}): BrushSession | null {
    const part = this.parts.get(texKey);
    const layer = this.getActiveLayer(texKey);
    if (!part || !layer) return null;
    if (this.floating && this.floating.texKey === texKey) this.commitFloatingTransform();

    const before = [this.snapshotPart(texKey)].filter((snap): snap is PartSnapshot => Boolean(snap));
    const point = partToTex(texKey, partPt);
    const radius = partRadiusToTexPx(texKey, (opts.size ?? 4) * 0.5);
    const rgbin = cssToRgba(opts.color ?? '#1a1a1e', opts.alpha ?? 1);
    const tool = opts.tool ?? 'calligraphy';
    const mirror = Boolean(opts.mirror);

    let smudgeCarry: number[] | null = null;
    if (tool === 'smudge') {
      const ctx = this.ctxOf(part.compositeCanvas);
      const ix = clamp(Math.round(point.x), 0, part.width - 1);
      const iy = clamp(Math.round(point.y), 0, part.height - 1);
      const px = ctx.getImageData(ix, iy, 1, 1).data;
      smudgeCarry = px[3] > 8 ? [px[0], px[1], px[2], Math.round(px[3] * (opts.alpha ?? 1))] : rgbin.slice();
    }

    const session: BrushSession = {
      texKey,
      layerId: layer.id,
      tool,
      rgba: rgbin,
      radiusPx: radius,
      mirror,
      smudgeCarry,
      lastTexPt: point,
      lastTime: nowMs(),
      pts: [point],
      dirty: false,
      before,
    };

    const dabRadius = tool === 'calligraphy' ? radius * 0.85 : radius;
    this.withLayer(layer, tool === 'eraser', (ctx) => {
      stampDab(ctx, tool, point.x, point.y, dabRadius, rgbin, smudgeCarry);
      if (mirror) stampDab(ctx, tool, part.width - point.x, point.y, dabRadius, rgbin, smudgeCarry);
    });
    session.dirty = true;
    this.recomposite(texKey);
    this.emit('paint');
    return session;
  }

  continueBrushStroke(session: BrushSession | null, partPt: PartPoint, pressure = 0): void {
    if (!session) return;
    const part = this.parts.get(session.texKey);
    const layer = part?.layers.find((item) => item.id === session.layerId);
    if (!part || !layer) return;

    const point = partToTex(session.texKey, partPt);
    const prev = session.lastTexPt;
    const dx = point.x - prev.x;
    const dy = point.y - prev.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.35) return;
    session.pts.push(point);

    const now = nowMs();
    const dt = Math.max(4, now - session.lastTime);
    const speed = dist / dt;
    let radius = session.radiusPx;
    if (session.tool === 'calligraphy') {
      const pressMul = pressure > 0.05 && pressure !== 0.5 ? 0.45 + pressure * 1.1 : 1;
      radius = Math.max(0.7, session.radiusPx * pressMul * clamp(1.18 - speed * 0.35, 0.42, 1.25));
    }

    if (session.tool === 'smudge' && session.smudgeCarry) {
      const ctx = this.ctxOf(part.compositeCanvas);
      const ix = clamp(Math.round(point.x), 0, part.width - 1);
      const iy = clamp(Math.round(point.y), 0, part.height - 1);
      const sample = ctx.getImageData(ix, iy, 1, 1).data;
      if (sample[3] > 6) {
        for (let k = 0; k < 3; k += 1) {
          session.smudgeCarry[k] = Math.round(session.smudgeCarry[k] * 0.72 + sample[k] * 0.28);
        }
        session.smudgeCarry[3] = Math.round(session.smudgeCarry[3] * 0.8 + sample[3] * 0.2);
      }
    }

    const step = Math.max(0.65, radius * (session.tool === 'airbrush' ? 0.55 : 0.28));
    const steps = Math.max(1, Math.ceil(dist / step));
    this.withLayer(layer, session.tool === 'eraser', (ctx) => {
      for (let i = 1; i <= steps; i += 1) {
        const f = i / steps;
        const px = prev.x + dx * f;
        const py = prev.y + dy * f;
        stampDab(ctx, session.tool, px, py, radius, session.rgba, session.smudgeCarry);
        if (session.mirror) stampDab(ctx, session.tool, part.width - px, py, radius, session.rgba, session.smudgeCarry);
      }
    });

    session.lastTexPt = point;
    session.lastTime = now;
    session.dirty = true;
    this.recomposite(session.texKey);
    this.emit('paint');
  }

  /** 收笔：把落笔前拍好的快照压进撤销栈。 */
  finishBrushStroke(session: BrushSession | null): boolean {
    if (!session || !session.dirty) return false;
    session.dirty = false;
    this.pushSnapshots(session.before, session.tool === 'eraser' ? '橡皮擦除' : '画笔绘制');
    this.emit('commit');
    this.scheduleSave();
    return true;
  }

  floodFillBucket(texKey: PartTexKey, partPt: PartPoint, color: string, alpha = 1, tolerance = 32): boolean {
    const part = this.parts.get(texKey);
    const layer = this.getActiveLayer(texKey);
    if (!part || !layer) return false;
    const width = part.width;
    const height = part.height;
    const tex = partToTex(texKey, partPt);
    const sx = Math.round(tex.x);
    const sy = Math.round(tex.y);
    if (sx < 0 || sx >= width || sy < 0 || sy >= height) return false;

    const ctx = this.ctxOf(layer.canvas);
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const startIdx = (sy * width + sx) * 4;
    const sr = data[startIdx];
    const sg = data[startIdx + 1];
    const sb = data[startIdx + 2];
    const sa = data[startIdx + 3];
    const [fr, fg, fb, fa] = cssToRgba(color, alpha);

    if (layer.alphaLock && sa < 4) return false;
    if (Math.abs(sr - fr) <= 1 && Math.abs(sg - fg) <= 1 && Math.abs(sb - fb) <= 1 && Math.abs(sa - fa) <= 2) {
      return false;
    }

    this.pushUndo(texKey, '油漆桶填色');
    const tol = clamp(tolerance, 0, 180);
    const tolSq = tol * tol * 4;
    const visited = new Uint8Array(width * height);

    const matches = (pos: number): boolean => {
      const offset = pos * 4;
      const da = data[offset + 3] - sa;
      if (sa < 8 && data[offset + 3] < 8) return true;
      const dr = data[offset] - sr;
      const dg = data[offset + 1] - sg;
      const db = data[offset + 2] - sb;
      return dr * dr + dg * dg + db * db + da * da <= tolSq;
    };

    const stack = new Int32Array(width * height);
    let top = 0;
    const startPos = sy * width + sx;
    stack[top++] = startPos;
    visited[startPos] = 1;
    const fringe: number[] = [];

    while (top > 0) {
      const pos = stack[--top];
      const offset = pos * 4;
      if (layer.alphaLock) {
        if (data[offset + 3] > 0) {
          data[offset] = fr;
          data[offset + 1] = fg;
          data[offset + 2] = fb;
        }
      } else {
        data[offset] = fr;
        data[offset + 1] = fg;
        data[offset + 2] = fb;
        data[offset + 3] = fa;
      }

      const x = pos % width;
      const y = (pos - x) / width;
      const neighbours: number[] = [];
      if (x > 0) neighbours.push(pos - 1);
      if (x + 1 < width) neighbours.push(pos + 1);
      if (y > 0) neighbours.push(pos - width);
      if (y + 1 < height) neighbours.push(pos + width);
      for (const next of neighbours) {
        if (visited[next]) continue;
        visited[next] = 1;
        if (matches(next)) stack[top++] = next;
        else fringe.push(next);
      }
    }

    if (!layer.alphaLock && tol >= 8) {
      for (const pos of fringe) {
        const offset = pos * 4;
        if (data[offset + 3] < 220 && sa < 8) {
          data[offset] = Math.round((data[offset] * data[offset + 3] + fr * (255 - data[offset + 3])) / 255);
          data[offset + 1] = Math.round((data[offset + 1] * data[offset + 3] + fg * (255 - data[offset + 3])) / 255);
          data[offset + 2] = Math.round((data[offset + 2] * data[offset + 3] + fb * (255 - data[offset + 3])) / 255);
          data[offset + 3] = Math.max(data[offset + 3], Math.round(fa * 0.65));
        }
      }
    }

    ctx.putImageData(image, 0, 0);
    this.recomposite(texKey);
    this.emit('paint');
    this.scheduleSave();
    return true;
  }

  /** 吸管：读合成图颜色，透明返回 null。 */
  sampleCompositeHex(texKey: PartTexKey, partPt: PartPoint): string | null {
    const part = this.parts.get(texKey);
    if (!part) return null;
    const tex = partToTex(texKey, partPt);
    const x = clamp(Math.round(tex.x), 0, part.width - 1);
    const y = clamp(Math.round(tex.y), 0, part.height - 1);
    const data = this.ctxOf(part.compositeCanvas).getImageData(x, y, 1, 1).data;
    if (data[3] < 8) return null;
    const hex = (value: number): string => value.toString(16).padStart(2, '0');
    return `#${hex(data[0])}${hex(data[1])}${hex(data[2])}`;
  }

  // ---------- 选区 / 导入图片 / 浮动变换 ----------

  getFloatingTransform(): FloatingTransform | null {
    return this.floating;
  }

  hasFloatingTransformFor(texKey: PartTexKey): boolean {
    return this.floating?.texKey === texKey;
  }

  /** 从部位坐标多边形剪出选区，内容以浮动状态挂在当前图层之上。 */
  createSelectionFromPartPolygon(texKey: PartTexKey, partPoly: PartPoint[]): FloatingTransform | null {
    const part = this.parts.get(texKey);
    const layer = this.getActiveLayer(texKey);
    if (!part || !layer || !Array.isArray(partPoly) || partPoly.length < 3) return null;
    if (this.floating) this.commitFloatingTransform();

    const texPoly = partPoly.map((pt) => partToTex(texKey, pt));
    let minX = part.width;
    let minY = part.height;
    let maxX = 0;
    let maxY = 0;
    for (const pt of texPoly) {
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x);
      maxY = Math.max(maxY, pt.y);
    }
    const ix0 = clamp(Math.floor(minX), 0, part.width - 1);
    const iy0 = clamp(Math.floor(minY), 0, part.height - 1);
    const ix1 = clamp(Math.ceil(maxX), 0, part.width);
    const iy1 = clamp(Math.ceil(maxY), 0, part.height);
    const bw = ix1 - ix0;
    const bh = iy1 - iy0;
    if (bw < 2 || bh < 2) return null;

    const before = [this.snapshotPart(texKey)].filter((snap): snap is PartSnapshot => Boolean(snap));
    const srcCanvas = this.createCanvas(bw, bh);
    const srcCtx = this.ctxOf(srcCanvas);
    srcCtx.save();
    srcCtx.beginPath();
    srcCtx.moveTo(texPoly[0].x - ix0, texPoly[0].y - iy0);
    for (let i = 1; i < texPoly.length; i += 1) srcCtx.lineTo(texPoly[i].x - ix0, texPoly[i].y - iy0);
    srcCtx.closePath();
    srcCtx.clip();
    srcCtx.drawImage(layer.canvas, ix0, iy0, bw, bh, 0, 0, bw, bh);
    srcCtx.restore();
    if (!this.isCanvasNonEmpty(srcCanvas)) return null;

    const layerCtx = this.ctxOf(layer.canvas);
    layerCtx.save();
    layerCtx.globalCompositeOperation = 'destination-out';
    layerCtx.beginPath();
    layerCtx.moveTo(texPoly[0].x, texPoly[0].y);
    for (let i = 1; i < texPoly.length; i += 1) layerCtx.lineTo(texPoly[i].x, texPoly[i].y);
    layerCtx.closePath();
    layerCtx.fill();
    layerCtx.restore();

    this.floating = {
      texKey,
      layerId: layer.id,
      kind: 'selection',
      preSnap: before,
      srcCanvas,
      w: bw,
      h: bh,
      cx: ix0 + bw * 0.5,
      cy: iy0 + bh * 0.5,
      scaleX: 1,
      scaleY: 1,
      rot: 0,
    };
    this.recomposite(texKey);
    this.emit('selection');
    return this.floating;
  }

  /** 导入图片为浮动图层，可先去白底再缩放旋转落位。 */
  importImageAsLayer(
    texKey: PartTexKey,
    img: CanvasImageSource & { width: number; height: number; naturalWidth?: number; naturalHeight?: number },
    name?: string,
    opts?: { removeWhiteBg?: boolean },
  ): FloatingTransform | null {
    const part = this.parts.get(texKey);
    if (!part || !img || part.layers.length >= MAX_LAYERS) return null;
    if (this.floating) this.commitFloatingTransform();

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;
    const maxDim = Math.max(natW, natH);
    const downScale = maxDim > 512 ? 512 / maxDim : 1;
    const sw = Math.max(1, Math.round(natW * downScale));
    const sh = Math.max(1, Math.round(natH * downScale));
    const srcCanvas = this.createCanvas(sw, sh);
    const srcCtx = this.ctxOf(srcCanvas);
    srcCtx.drawImage(img, 0, 0, sw, sh);
    if (opts?.removeWhiteBg) this.stripWhiteBackground(srcCtx, sw, sh);

    const before = [this.snapshotPart(texKey)].filter((snap): snap is PartSnapshot => Boolean(snap));
    const layer = this.makeLayer(part.width, part.height, (name ?? '导入图片').slice(0, 28));
    part.layers.push(layer);
    part.activeLayerId = layer.id;
    const fitScale = Math.min((part.width * 0.72) / sw, (part.height * 0.72) / sh);
    this.floating = {
      texKey,
      layerId: layer.id,
      kind: 'import',
      preSnap: before,
      srcCanvas,
      w: sw,
      h: sh,
      cx: part.width * 0.5,
      cy: part.height * 0.5,
      scaleX: fitScale,
      scaleY: fitScale,
      rot: 0,
    };
    this.recomposite(texKey);
    this.emit('selection');
    return this.floating;
  }

  updateFloatingTransform(patch: { cx?: number; cy?: number; scaleX?: number; scaleY?: number; rot?: number }): boolean {
    const ft = this.floating;
    if (!ft) return false;
    if (typeof patch.cx === 'number' && Number.isFinite(patch.cx)) ft.cx = patch.cx;
    if (typeof patch.cy === 'number' && Number.isFinite(patch.cy)) ft.cy = patch.cy;
    if (typeof patch.scaleX === 'number') ft.scaleX = clamp(patch.scaleX, 0.05, 8);
    if (typeof patch.scaleY === 'number') ft.scaleY = clamp(patch.scaleY, 0.05, 8);
    if (typeof patch.rot === 'number') ft.rot = patch.rot;
    this.recomposite(ft.texKey);
    this.emit('paint');
    return true;
  }

  removeFloatingWhiteBg(): boolean {
    const ft = this.floating;
    if (!ft || !ft.srcCanvas) return false;
    const ctx = this.ctxOf(ft.srcCanvas);
    this.stripWhiteBackground(ctx, ft.srcCanvas.width, ft.srcCanvas.height);
    this.recomposite(ft.texKey);
    this.emit('paint');
    return true;
  }

  commitFloatingTransform(): boolean {
    const ft = this.floating;
    if (!ft) return false;
    this.floating = null;
    const part = this.parts.get(ft.texKey);
    const layer = part?.layers.find((item) => item.id === ft.layerId);
    if (!part || !layer) {
      this.recomposite(ft.texKey);
      return false;
    }
    this.drawFloating(this.ctxOf(layer.canvas), ft);
    if (ft.preSnap.length) this.pushSnapshots(ft.preSnap, ft.kind === 'import' ? '导入图片图层' : '选区变换');
    this.recomposite(ft.texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  cancelFloatingTransform(): boolean {
    const ft = this.floating;
    if (!ft) return false;
    this.floating = null;
    if (ft.preSnap[0]) this.restorePartSnapshot(ft.preSnap[0]);
    else this.recomposite(ft.texKey);
    this.emit('layers');
    return true;
  }

  duplicateFloatingTransform(): boolean {
    const ft = this.floating;
    if (!ft) return false;
    const part = this.parts.get(ft.texKey);
    const layer = part?.layers.find((item) => item.id === ft.layerId);
    if (!part || !layer) return false;
    this.drawFloating(this.ctxOf(layer.canvas), ft);
    if (ft.preSnap.length) this.pushSnapshots(ft.preSnap, '复制选区内容');
    const snap = this.snapshotPart(ft.texKey);
    ft.preSnap = snap ? [snap] : [];
    ft.cx += 10;
    ft.cy += 10;
    this.recomposite(ft.texKey);
    this.emit('selection');
    this.scheduleSave();
    return true;
  }

  deleteFloatingTransform(): boolean {
    const ft = this.floating;
    if (!ft) return false;
    const part = this.parts.get(ft.texKey);
    this.floating = null;
    if (ft.kind === 'import' && part) {
      const index = part.layers.findIndex((item) => item.id === ft.layerId);
      if (index >= 0) part.layers.splice(index, 1);
      if (part.layers.length) part.activeLayerId = part.layers[part.layers.length - 1].id;
      if (ft.preSnap.length) this.pushSnapshots(ft.preSnap, '取消导入图片');
    } else if (ft.preSnap.length) {
      this.pushSnapshots(ft.preSnap, '删除选区像素');
    }
    this.recomposite(ft.texKey);
    this.emit('layers');
    this.scheduleSave();
    return true;
  }

  // ---------- 选项 / 自动底色 / 签名 ----------

  setOption(key: keyof PixelTextureOptions, value: boolean): void {
    if (!(key in this.options) || this.options[key] === Boolean(value)) return;
    this.pushUndo(null, '修改透明贴图选项');
    this.options[key] = Boolean(value);
    this.emit('options');
    this.scheduleSave();
  }

  /** 画下第一笔前，把自动铺的底色层（按名字匹配）清掉。 */
  clearAutoBakedBaseLayers(
    texKeys: PartTexKey | PartTexKey[],
    layerNames: string[] = ['皮肤底色', '四肢渐变底色', '默认爪套', '外耳渐变', '身体分区与渐变', '头部底纹与分区', '尾巴渐变与尾尖', '默认尾尖', '默认内耳', '默认眼底', '默认肉垫'],
  ): boolean {
    const keys = Array.isArray(texKeys) ? texKeys : [texKeys];
    let changed = false;
    for (const key of keys) {
      const part = this.parts.get(key);
      if (!part || !part.layers.length) continue;
      const kept = part.layers.filter((layer) => !layerNames.includes(layer.name));
      if (kept.length === part.layers.length) continue;
      changed = true;
      if (!kept.length) {
        const blank = this.makeLayer(part.width, part.height, '图层 1');
        part.layers = [blank];
        part.activeLayerId = blank.id;
      } else {
        part.layers = kept;
        if (part.layers[0]) part.layers[0].clipToBelow = false;
        if (!part.layers.some((layer) => layer.id === part.activeLayerId)) {
          part.activeLayerId = part.layers[part.layers.length - 1].id;
        }
      }
      this.recomposite(key);
    }
    if (changed) {
      this.emit('layers');
      this.scheduleSave();
    }
    return changed;
  }

  /** 记录当前工程是从哪份皮肤烘出来的，用于判断要不要重新铺底。 */
  setSignature(signature: string | null): void {
    this.signature = signature;
  }

  getSignature(): string | null {
    return this.signature;
  }

  // ---------- 导出 ----------

  /** 各部位合成图 → base64 PNG（不含 data 前缀），空部位省略。 */
  exportPartTextures(): Partial<Record<PartTexKey, string>> {
    const out: Partial<Record<PartTexKey, string>> = {};
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (!part || !this.isCanvasNonEmpty(part.compositeCanvas)) continue;
      try {
        const url = part.compositeCanvas.toDataURL('image/png');
        const base64 = url.replace(/^data:image\/png;base64,/, '');
        if (base64 && base64 !== url) out[key] = base64;
      } catch {
        // 画布被污染时跳过该部位
      }
    }
    return out;
  }

  /** 只导出用户动过笔的部位（自动铺的底色不算手绘），用于写进 `.kspet`。 */
  exportPaintedTextures(): Partial<Record<PartTexKey, string>> {
    const out: Partial<Record<PartTexKey, string>> = {};
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (!part?.painted || !this.isCanvasNonEmpty(part.compositeCanvas)) continue;
      try {
        const url = part.compositeCanvas.toDataURL('image/png');
        const base64 = url.replace(/^data:image\/png;base64,/, '');
        if (base64 && base64 !== url) out[key] = base64;
      } catch {
        // 画布被污染时跳过该部位
      }
    }
    return out;
  }

  /** 读入 `.kspet` 里的部位贴图：替换该部位图层（底色层保留），并标记为手绘。 */
  async loadPartTextures(textures: Record<string, string> | null | undefined): Promise<number> {
    if (!textures || typeof Image === 'undefined') return 0;
    const jobs: Promise<void>[] = [];
    let loaded = 0;
    for (const key of PART_TEXTURE_KEYS) {
      const data = textures[key];
      if (typeof data !== 'string' || !data.trim()) continue;
      const part = this.parts.get(key);
      if (!part) continue;
      const layer = this.makeLayer(part.width, part.height, '导入贴图');
      const base = part.layers[0];
      part.layers = base ? [base, layer] : [layer];
      if (base) base.clipToBelow = false;
      part.activeLayerId = layer.id;
      part.painted = true;
      loaded += 1;
      jobs.push(
        new Promise<void>((resolve) => {
          const image = new Image();
          image.onload = () => {
            this.ctxOf(layer.canvas).drawImage(image, 0, 0, part.width, part.height);
            this.recomposite(key);
            resolve();
          };
          image.onerror = () => resolve();
          image.src = data.startsWith('data:') ? data : `data:image/png;base64,${data}`;
        }),
      );
    }
    await Promise.all(jobs);
    if (loaded) {
      this.emit('restore');
      this.scheduleSave();
    }
    return loaded;
  }

  /** 把合成图写进导出对象：带贴图时清掉旧矢量花纹，避免双重渲染。 */
  applyToExportObject(raw: KurocatRaw): KurocatRaw {
    const textures = this.exportPartTextures();
    if (!Object.keys(textures).length) return raw;
    const options: Record<string, boolean> = {};
    if (this.options.hideDefaultPupil) options.hideDefaultPupil = true;
    if (textures.head || this.options.hideDefaultNose) options.hideDefaultNose = true;
    if (textures.head || this.options.hideDefaultMouth) options.hideDefaultMouth = true;
    const out: KurocatRaw = { ...raw, partTextures: textures, partTextureOptions: options };
    delete out.regions;
    delete out.marks;
    return sanitizeKurocatForExport(out, typeof raw.preview === 'string' ? raw.preview : undefined);
  }

  // ---------- 从皮肤铺底 ----------

  /**
   * 用当前皮肤把每个部位"原本的样子"烘进底图：毛色、花纹、内耳、五官、肉垫、尾尖……
   * 拆件总览与部位编辑器读的就是这张图，所以拆开后看到的仍是这只猫本身。
   * 底图不算手绘（`painted=false`），渲染层不会把它当贴图盖到 2D/3D 预览上。
   */
  rasterizeFromSkin(skin: CatSkinConfig): void {
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (!part) continue;
      const layer = part.layers[0];
      const ctx = this.ctxOf(layer.canvas);
      paintPartLook(ctx, key, part.width, part.height, skin);
      layer.name = '皮肤底色';
      part.painted = false;
      this.recomposite(key);
    }
    this.emit('reset');
    this.scheduleSave();
  }

  /**
   * 「铺皮肤底色」按钮：按当前毛色重铺底图，但保留手绘图层、可撤销。
   * 只对本来就只有一层自动底色的部位生效；动过笔的部位原样保留，避免覆盖用户的画。
   */
  rebaseFromSkin(skin: CatSkinConfig): void {
    const targets = PART_TEXTURE_KEYS.filter((key) => {
      const part = this.parts.get(key);
      return part && !part.painted && part.layers.length === 1;
    });
    if (!targets.length) return;
    const snaps = targets.map((key) => this.snapshotPart(key)).filter((snap): snap is PartSnapshot => Boolean(snap));
    for (const key of targets) {
      const part = this.parts.get(key);
      if (!part) continue;
      const layer = part.layers[0];
      paintPartLook(this.ctxOf(layer.canvas), key, part.width, part.height, skin);
      layer.name = '皮肤底色';
      this.recomposite(key);
    }
    this.pushSnapshots(snaps, '铺皮肤底色', false);
    this.emit('reset');
    this.scheduleSave();
  }

  /**
   * 换猫/重置时清空整个画板：丢掉所有部位的手绘图层、撤销栈与浮层，按新皮肤重铺底图。
   * 与 rasterizeFromSkin 不同，这里会真正删除多余图层并清空历史，避免旧猫笔迹带到新猫。
   */
  resetAll(skin: CatSkinConfig): void {
    this.parts.clear();
    this.scratch.clear();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.floating = null;
    // 换猫/重置必须清掉上一只猫的透明贴图选项，否则 hideDefaultPupil 会残留
    this.options.hideDefaultPupil = false;
    this.options.hideDefaultNose = false;
    this.options.hideDefaultMouth = false;
    for (const key of PART_TEXTURE_KEYS) {
      this.initPart(key);
      const part = this.parts.get(key);
      if (!part) continue;
      const layer = part.layers[0];
      layer.name = '皮肤底色';
      paintPartLook(this.ctxOf(layer.canvas), key, part.width, part.height, skin);
      this.recomposite(key);
    }
    this.signature = null;
    this.emit('reset');
    this.emit('options');
    this.emit('undo');
    this.scheduleSave();
  }

  /**
   * 旧工程升级：只重烘「从没动过笔、只有一层皮肤底色」的部位。
   * 动过笔的部位保持原样，避免把用户的手绘覆盖掉。
   */
  refreshBakedLook(skin: CatSkinConfig): number {
    let changed = 0;
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (!part || part.painted || part.layers.length !== 1) continue;
      const layer = part.layers[0];
      if (!layer || layer.name !== '皮肤底色') continue;
      paintPartLook(this.ctxOf(layer.canvas), key, part.width, part.height, skin);
      this.recomposite(key);
      changed += 1;
    }
    if (changed) {
      this.emit('reset');
      this.scheduleSave();
    }
    return changed;
  }

  // ---------- 序列化 / IndexedDB ----------

  serializeProject(skin?: CatSkinConfig | null): SerializedProject {
    const parts: Record<string, SerializedPart> = {};
    for (const key of PART_TEXTURE_KEYS) {
      const part = this.parts.get(key);
      if (!part) continue;
      parts[key] = {
        activeLayerId: part.activeLayerId,
        layers: part.layers.map((layer) => {
          const source = this.layerSource(key, layer);
          return {
            id: layer.id,
            name: layer.name,
            visible: layer.visible,
            opacity: layer.opacity,
            blendMode: layer.blendMode,
            clipToBelow: layer.clipToBelow,
            alphaLock: layer.alphaLock,
            png: this.isCanvasNonEmpty(source) ? source.toDataURL('image/png') : null,
          };
        }),
        painted: part.painted ? true : undefined,
      };
    }
    return {
      projectFormat: PROJECT_FORMAT,
      savedAt: Date.now(),
      skin: skin ? (JSON.parse(JSON.stringify(skin)) as Record<string, unknown>) : null,
      options: { ...this.options },
      parts,
    };
  }

  async restoreProject(project: SerializedProject | null | undefined): Promise<boolean> {
    if (!project || typeof project !== 'object' || !project.parts) return false;
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    if (project.options) {
      this.options = {
        hideDefaultPupil: Boolean(project.options.hideDefaultPupil),
        hideDefaultNose: Boolean(project.options.hideDefaultNose),
        hideDefaultMouth: Boolean(project.options.hideDefaultMouth),
      };
    }
    const loads: Promise<void>[] = [];
    for (const key of PART_TEXTURE_KEYS) {
      const spec = PART_TEXTURE_SPECS[key];
      const source = project.parts[key];
      if (!source || !Array.isArray(source.layers) || !source.layers.length) {
        this.initPart(key);
        continue;
      }
      const composite = this.createCanvas(spec.width, spec.height);
      const layers = source.layers.map((item) => {
        const canvas = this.createCanvas(spec.width, spec.height);
        const layer: PixelLayer = {
          id: item.id || nextLayerId(),
          name: String(item.name ?? '图层').slice(0, 28),
          visible: item.visible !== false,
          opacity: typeof item.opacity === 'number' ? clamp(item.opacity, 0, 1) : 1,
          blendMode: isPixelBlendMode(item.blendMode) ? item.blendMode : 'normal',
          clipToBelow: Boolean(item.clipToBelow),
          alphaLock: Boolean(item.alphaLock),
          canvas,
        };
        if (item.png && typeof Image !== 'undefined') {
          loads.push(
            new Promise<void>((resolve) => {
              const image = new Image();
              image.onload = () => {
                this.ctxOf(canvas).drawImage(image, 0, 0, spec.width, spec.height);
                resolve();
              };
              image.onerror = () => resolve();
              image.src = item.png as string;
            }),
          );
        }
        return layer;
      });
      if (layers[0]) layers[0].clipToBelow = false;
      this.parts.set(key, {
        texKey: key,
        width: spec.width,
        height: spec.height,
        layers,
        activeLayerId: source.activeLayerId ?? layers[layers.length - 1].id,
        compositeCanvas: composite,
        rev: 1,
        painted:
          source.painted === true ||
          (source.painted === undefined && source.layers.some((item) => item.name !== '皮肤底色')),
      });
    }
    await Promise.all(loads);
    this.recompositeAll();
    this.emit('restore');
    return true;
  }

  setSkinGetter(fn: (() => Record<string, unknown> | null) | null): void {
    this.skinGetter = fn;
  }

  scheduleSave(): void {
    if (this.disposed || typeof window === 'undefined') return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      void this.saveNow();
    }, PROJECT_SAVE_DEBOUNCE_MS);
  }

  async saveNow(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      if (!db) return;
      const payload = this.serializeProject();
      const raw = this.skinGetter?.() ?? null;
      if (raw) payload.skin = raw;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PROJECT_DB_STORE, 'readwrite');
        tx.objectStore(PROJECT_DB_STORE).put(payload, PROJECT_DB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // 隐私模式 / 配额不足时静默失败，不打断绘制
    }
  }

  async loadSavedProject(): Promise<SerializedProject | null> {
    if (typeof indexedDB === 'undefined') return null;
    try {
      const db = await this.openDb();
      if (!db) return null;
      const payload = await new Promise<SerializedProject | null>((resolve, reject) => {
        const tx = db.transaction(PROJECT_DB_STORE, 'readonly');
        const req = tx.objectStore(PROJECT_DB_STORE).get(PROJECT_DB_KEY);
        req.onsuccess = () => resolve((req.result as SerializedProject) ?? null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return payload;
    } catch {
      return null;
    }
  }

  /** 清空持久化的画板工程：换猫时若画板还没启动，用它避免下次启动恢复上一只猫的笔迹。 */
  async clearSavedProject(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      if (!db) return;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(PROJECT_DB_STORE, 'readwrite');
        tx.objectStore(PROJECT_DB_STORE).delete(PROJECT_DB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
      db.close();
    } catch {
      // 隐私模式 / 配额不足时静默失败
    }
  }

  onChange(fn: (kind: PixelChangeKind) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const index = this.listeners.indexOf(fn);
      if (index >= 0) this.listeners.splice(index, 1);
    };
  }

  dispose(): void {
    this.disposed = true;
    if (typeof window !== 'undefined') window.clearTimeout(this.saveTimer);
    this.listeners.length = 0;
    this.parts.clear();
    this.scratch.clear();
    this.floating = null;
  }

  // ---------- 内部 ----------

  private emit(kind: PixelChangeKind): void {
    for (const listener of this.listeners.slice()) {
      try {
        listener(kind);
      } catch {
        // 监听器异常不影响引擎
      }
    }
  }

  private initPart(texKey: PartTexKey): void {
    const spec = PART_TEXTURE_SPECS[texKey];
    const layer = this.makeLayer(spec.width, spec.height, '图层 1');
    this.parts.set(texKey, {
      texKey,
      width: spec.width,
      height: spec.height,
      layers: [layer],
      activeLayerId: layer.id,
      compositeCanvas: this.createCanvas(spec.width, spec.height),
      rev: 1,
    });
    this.liveCanvasMap[texKey] = null;
    this.liveRevMap[texKey] = 1;
  }

  private makeLayer(width: number, height: number, name: string): PixelLayer {
    return {
      id: nextLayerId(),
      name,
      visible: true,
      opacity: 1,
      blendMode: 'normal',
      clipToBelow: false,
      alphaLock: false,
      canvas: this.createCanvas(width, height),
    };
  }

  private ctxOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) ?? canvas.getContext('2d');
    if (!ctx) throw new Error('pixel-layers: 2D context unavailable');
    return ctx as CanvasRenderingContext2D;
  }

  /** 按工具/图层状态设定混合模式后落笔，退出时恢复上下文。 */
  private withLayer(layer: PixelLayer, isEraser: boolean, fn: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = this.ctxOf(layer.canvas);
    ctx.save();
    if (isEraser) ctx.globalCompositeOperation = 'destination-out';
    else if (layer.alphaLock) ctx.globalCompositeOperation = 'source-atop';
    else ctx.globalCompositeOperation = 'source-over';
    fn(ctx);
    ctx.restore();
  }

  /** 图层当前可见内容（含未提交的浮动选区/图片）。 */
  private layerSource(texKey: PartTexKey, layer: PixelLayer): HTMLCanvasElement {
    const ft = this.floating;
    if (!ft || ft.texKey !== texKey || ft.layerId !== layer.id) return layer.canvas;
    const part = this.parts.get(texKey);
    if (!part) return layer.canvas;
    const canvas = this.createCanvas(part.width, part.height);
    const ctx = this.ctxOf(canvas);
    ctx.drawImage(layer.canvas, 0, 0);
    this.drawFloating(ctx, ft);
    return canvas;
  }

  private drawFloating(ctx: CanvasRenderingContext2D, ft: FloatingTransform): void {
    ctx.save();
    ctx.translate(ft.cx, ft.cy);
    ctx.rotate(ft.rot || 0);
    ctx.scale(ft.scaleX || 1, ft.scaleY || 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ft.srcCanvas, -ft.w * 0.5, -ft.h * 0.5, ft.w, ft.h);
    ctx.restore();
  }

  /** 以左上角像素为背景色，把相近颜色抠成透明（去白底/纯色底）。 */
  private stripWhiteBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (width < 1 || height < 1) return;
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    if (!data.length) return;
    const r0 = data[0];
    const g0 = data[1];
    const b0 = data[2];
    for (let i = 0; i < data.length; i += 4) {
      const dist = Math.hypot(data[i] - r0, data[i + 1] - g0, data[i + 2] - b0);
      if (dist < 38) data[i + 3] = 0;
      else if (dist < 62) data[i + 3] = Math.round(data[i + 3] * ((dist - 38) / 24));
    }
    ctx.putImageData(image, 0, 0);
  }

  private scratchCanvas(width: number, height: number, slot: 'a' | 'b'): HTMLCanvasElement {
    const key = `${slot}:${width}x${height}`;
    let canvas = this.scratch.get(key);
    if (!canvas) {
      canvas = this.createCanvas(width, height);
      this.scratch.set(key, canvas);
    }
    this.ctxOf(canvas).clearRect(0, 0, width, height);
    return canvas;
  }

  private isCanvasNonEmpty(canvas: HTMLCanvasElement): boolean {
    if (!canvas.width || !canvas.height) return false;
    try {
      const data = this.ctxOf(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  private snapshotPart(texKey: PartTexKey): PartSnapshot | null {
    const part = this.parts.get(texKey);
    if (!part) return null;
    return {
      texKey,
      activeLayerId: part.activeLayerId,
      layers: part.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        visible: layer.visible,
        opacity: layer.opacity,
        blendMode: layer.blendMode,
        clipToBelow: layer.clipToBelow,
        alphaLock: layer.alphaLock,
        imageData: this.ctxOf(layer.canvas).getImageData(0, 0, part.width, part.height),
      })),
    };
  }

  private restorePartSnapshot(snap: PartSnapshot): void {
    const part = this.parts.get(snap.texKey);
    if (!part) return;
    part.layers = snap.layers.map((item) => {
      const canvas = this.createCanvas(part.width, part.height);
      this.ctxOf(canvas).putImageData(item.imageData, 0, 0);
      return {
        id: item.id,
        name: item.name,
        visible: item.visible,
        opacity: item.opacity,
        blendMode: item.blendMode,
        clipToBelow: item.clipToBelow,
        alphaLock: item.alphaLock,
        canvas,
      };
    });
    part.activeLayerId = snap.activeLayerId;
    this.recomposite(snap.texKey);
  }

  private openDb(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(PROJECT_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(PROJECT_DB_STORE)) db.createObjectStore(PROJECT_DB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
}
