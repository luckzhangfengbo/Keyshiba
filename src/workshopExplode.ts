import type { CatSkinConfig } from './catSkins';
import { PART_TEXTURE_SPECS } from './kurocatSpec';
import {
  type BrushToolId,
  type PartTexKey,
  type PixelLayerEngine,
} from './pixelLayers.ts';
import { PART_VIEWS } from './partLook.ts';
import { onLangChange, tr, translateDom } from './workshopI18n';

/**
 * 拆件舞台（照 KuroCat 参考实现重做）：
 * - 总览：Canvas 画真实部位轮廓，透明纸贴图 `clip()` 进轮廓，虚线标明部位连接；
 * - 顶部部位标签 + 画布命中：点一块进入同一画布内的「部件编辑模式」，直绘 / 填色 / 吸管 / 导入图片；
 * - 编辑完返回总览，12 块部位的改动通过 PixelLayerEngine 自动同步 2D/3D 与 .kspet。
 */

type PartId = 'ears' | 'head' | 'eyes' | 'body' | 'leftArm' | 'rightArm' | 'hindLeg' | 'hindPaws' | 'tail';

interface PartDef {
  id: PartId;
  label: string;
  keys: PartTexKey[];
  dx: number;
  dy: number;
}

const CW = 600;
const CH = 460;

const PARTS: PartDef[] = [
  { id: 'ears', label: '耳朵', keys: ['leftEar', 'rightEar'], dx: 0, dy: -86 },
  { id: 'head', label: '头部', keys: ['head'], dx: 0, dy: -36 },
  { id: 'eyes', label: '眼睛', keys: ['leftIris', 'rightIris'], dx: -126, dy: -78 },
  { id: 'body', label: '身体', keys: ['body'], dx: 0, dy: 46 },
  { id: 'leftArm', label: '左手臂', keys: ['leftArm'], dx: -146, dy: -2 },
  { id: 'rightArm', label: '右手臂', keys: ['rightArm'], dx: 146, dy: -2 },
  { id: 'hindLeg', label: '后腿', keys: ['hindLeg'], dx: -136, dy: 100 },
  { id: 'hindPaws', label: '坐姿后爪', keys: ['leftHindPaw', 'rightHindPaw'], dx: 0, dy: 100 },
  { id: 'tail', label: '尾巴', keys: ['tail'], dx: 122, dy: 100 },
];

const EDIT_TOOLS: { id: BrushToolId | 'bucket' | 'picker'; label: string }[] = [
  { id: 'pen', label: '画笔' },
  { id: 'soft', label: '柔边' },
  { id: 'eraser', label: '橡皮' },
  { id: 'bucket', label: '填色' },
  { id: 'picker', label: '吸管' },
];

const SPACE_LABELS: Partial<Record<PartTexKey, string>> = {
  leftEar: '左耳',
  rightEar: '右耳',
  head: '头部',
  leftIris: '左眼',
  rightIris: '右眼',
  body: '身体',
  leftArm: '左手臂',
  rightArm: '右手臂',
  tail: '尾巴',
  hindLeg: '后腿',
  leftHindPaw: '左后爪',
  rightHindPaw: '右后爪',
};

export interface ExplodeStudioOptions {
  engine: PixelLayerEngine;
  getSkin: () => CatSkinConfig;
  /** 「完整画板」按钮：跳到逐图层编辑器继续精修。 */
  onPick: (key: PartTexKey) => void;
  toast: (message: string) => void;
}

export interface ExplodeStudio {
  root: HTMLElement;
  refresh: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function createExplodeStudio(opts: ExplodeStudioOptions): ExplodeStudio {
  const root = el('section', 'we-studio');
  root.setAttribute('aria-label', '拆件舞台');

  const head = el('header', 'we-head');
  const headText = el('div', 'we-head-text');
  const title = el('h2');
  title.textContent = tr('拆开看');
  const sub = el('span', 'we-sub');
  sub.textContent = tr('点任意部位进编辑，直接画 / 叠色 / 清空');
  headText.append(title, sub);
  const backBtn = el('button', 'ws-btn ws-btn-ghost');
  backBtn.type = 'button';
  backBtn.textContent = tr('← 返回拆件');
  backBtn.hidden = true;
  const openBtn = el('button', 'ws-btn ws-btn-ghost');
  openBtn.type = 'button';
  openBtn.textContent = tr('完整画板');
  openBtn.hidden = true;
  head.append(headText, backBtn, openBtn);

  const pills = el('div', 'we-pills');
  pills.setAttribute('role', 'tablist');
  pills.setAttribute('aria-label', tr('身体组件'));
  const pillButtons = new Map<PartId, HTMLButtonElement>();
  for (const part of PARTS) {
    const btn = el('button', 'we-pill');
    btn.type = 'button';
    btn.dataset.part = part.id;
    btn.textContent = tr(part.label);
    btn.addEventListener('click', () => openPart(part.id));
    pills.appendChild(btn);
    pillButtons.set(part.id, btn);
  }

  const tip = el('div', 'we-tip');
  const tipText = el('span');
  tipText.textContent = tr('点任意部位直接画 · 虚线表示部位之间的连接');
  const tipClose = el('button');
  tipClose.type = 'button';
  tipClose.textContent = '×';
  tipClose.setAttribute('aria-label', tr('收起提示'));
  tipClose.addEventListener('click', () => {
    tipDismissed = true;
    tip.hidden = true;
  });
  tip.append(tipText, tipClose);

  const stage = el('div', 'we-stage');
  const canvas = el('canvas', 'we-canvas');
  stage.appendChild(canvas);

  const edit = el('div', 'we-editor');
  edit.hidden = true;
  const tools = el('div', 'we-tools');
  const toolButtons = new Map<string, HTMLButtonElement>();
  for (const tool of EDIT_TOOLS) {
    const btn = el('button', 'we-tool');
    btn.type = 'button';
    btn.dataset.tool = tool.id;
    btn.textContent = tr(tool.label);
    btn.addEventListener('click', () => setTool(tool.id));
    tools.appendChild(btn);
    toolButtons.set(tool.id, btn);
  }
  const colorField = el('label', 'we-edit-field');
  colorField.textContent = tr('颜色');
  const color = el('input');
  color.type = 'color';
  color.value = '#1f2024';
  colorField.appendChild(color);
  const sizeField = el('label', 'we-edit-field');
  sizeField.textContent = tr('笔尖');
  const size = el('input');
  size.type = 'range';
  size.min = '1';
  size.max = '48';
  size.value = '12';
  sizeField.appendChild(size);
  const alphaField = el('label', 'we-edit-field');
  alphaField.textContent = tr('浓淡');
  const alpha = el('input');
  alpha.type = 'range';
  alpha.min = '5';
  alpha.max = '100';
  alpha.value = '100';
  alphaField.appendChild(alpha);

  const importBtn = el('button', 'ws-btn ws-btn-ghost');
  importBtn.type = 'button';
  importBtn.textContent = tr('+ 导入图片');
  const importInput = el('input');
  importInput.type = 'file';
  importInput.accept = 'image/png,image/jpeg,image/webp';
  importInput.hidden = true;
  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => void importImage());

  const clearBtn = el('button', 'ws-btn ws-btn-ghost');
  clearBtn.type = 'button';
  clearBtn.textContent = tr('清空这块');
  clearBtn.addEventListener('click', () => {
    if (!activeTex) return;
    if (opts.engine.resetPartLook(activeTex, opts.getSkin())) opts.toast(tr('这块已恢复原样'));
    redraw();
  });

  tools.append(colorField, sizeField, alphaField, importBtn, clearBtn, importInput);
  const spaceRow = el('div', 'we-spaces');
  const spaceButtons = new Map<PartTexKey, HTMLButtonElement>();
  const editCanvas = el('canvas', 'we-edit-canvas');
  const editHint = el('span', 'we-edit-hint');
  editHint.textContent = tr('在透明纸上直接画；改动只影响这一块，返回后总览和预览同步刷新');
  edit.append(tools, spaceRow, editCanvas, editHint);

  const quick = el('div', 'we-quick');
  quick.hidden = true;
  const quickName = el('strong', 'we-quick-name');
  const quickColor = el('input');
  quickColor.type = 'color';
  quickColor.value = '#b45309';
  const quickColorLabel = el('label', 'we-quick-field');
  quickColorLabel.append(document.createTextNode(tr('叠色')), quickColor);
  const quickStrength = el('input');
  quickStrength.type = 'range';
  quickStrength.min = '5';
  quickStrength.max = '100';
  quickStrength.value = '40';
  const quickStrengthLabel = el('label', 'we-quick-field');
  quickStrengthLabel.append(document.createTextNode(tr('强度')), quickStrength);
  const tintBtn = el('button', 'ws-btn ws-btn-primary');
  tintBtn.type = 'button';
  tintBtn.textContent = tr('叠上颜色');
  tintBtn.addEventListener('click', tintSelected);
  const clearQuickBtn = el('button', 'ws-btn ws-btn-ghost');
  clearQuickBtn.type = 'button';
  clearQuickBtn.textContent = tr('清空整组');
  clearQuickBtn.addEventListener('click', clearSelected);
  const editBtn = el('button', 'ws-btn ws-btn-ghost');
  editBtn.type = 'button';
  editBtn.textContent = tr('画板精修');
  editBtn.addEventListener('click', () => {
    if (selected) openPart(selected);
  });
  quick.append(quickName, quickColorLabel, quickStrengthLabel, tintBtn, clearQuickBtn, editBtn);

  const foot = el('footer', 'we-foot');
  foot.textContent = tr('12 块部位 · 部位贴图只影响自己那块，其他块保持原样');

  root.append(head, pills, tip, stage, edit, quick, foot);

  let selected: PartId | null = null;
  let activeTex: PartTexKey | null = null;
  let activeTool: string = 'pen';
  let hover: PartId | null = null;
  let tipDismissed = false;
  let stroke: ReturnType<PixelLayerEngine['beginBrushStroke']> = null;
  const ctx = canvas.getContext('2d');
  const editCtx = editCanvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CW * dpr;
  canvas.height = CH * dpr;

  const d = (v: number): number => Math.round(v * dpr);
  const part = (id: PartId): PartDef => PARTS.find((item) => item.id === id)!;

  function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
  }

  function skinColor(id: PartId): string {
    const s = opts.getSkin();
    const pick = (value: unknown, fallback: string): string =>
      typeof value === 'string' && value.startsWith('#') ? value : fallback;
    switch (id) {
      case 'ears': return pick(s.earOuterColor, s.furColor);
      case 'head': return pick(s.furColor, '#f4efe4');
      case 'eyes': return pick(s.eyeColorTop, '#7cb6ef');
      case 'body': return pick(s.bellyBibColor, s.furColor);
      case 'leftArm':
      case 'rightArm':
      case 'hindLeg': return pick(s.armColor, s.furColor);
      case 'hindPaws': return pick(s.pawColor, s.furColor);
      case 'tail': return pick(s.tailColor, s.furColor);
    }
  }

  function texSkinColor(key: PartTexKey): string {
    const s = opts.getSkin();
    const pick = (value: unknown, fallback: string): string =>
      typeof value === 'string' && value.startsWith('#') ? value : fallback;
    switch (key) {
      case 'leftEar':
      case 'rightEar': return pick(s.earOuterColor, s.furColor);
      case 'leftIris':
      case 'rightIris': return pick(s.eyeColorTop, '#7cb6ef');
      case 'leftArm':
      case 'rightArm':
      case 'hindLeg': return pick(s.armColor, s.furColor);
      case 'leftHindPaw':
      case 'rightHindPaw': return pick(s.pawColor, s.furColor);
      case 'tail': return pick(s.tailColor, s.furColor);
      case 'body': return pick(s.bellyBibColor, s.furColor);
      case 'head': return pick(s.furColor, '#f4efe4');
    }
  }

  interface Metrics {
    ears: { x: number; y: number; rx: number; ry: number };
    head: { x: number; y: number; rx: number; ry: number };
    eyes: { x: number; y: number };
    body: { x: number; y: number; bw: number };
    leftArm: { x: number; y: number; h: number };
    rightArm: { x: number; y: number; h: number };
    hindLeg: { x: number; y: number; w: number; thick: number };
    hindPaws: { x: number; y: number };
    tail: { x: number; y: number; len: number };
  }

  function metrics(): Metrics {
    const s = opts.getSkin();
    const bw = clamp(s.bodyChubbiness ?? 1, 0.8, 1.25);
    const hs = clamp(s.headWidth ?? 1, 0.78, 1.32);
    const es = clamp(s.earScale ?? 1, 0.55, 1.55);
    const esp = clamp(s.earSpacing ?? 1, 0.7, 1.35);
    const tl = clamp(s.tailLengthScale ?? 1, 0.6, 1.4);
    const cx = CW * 0.5;
    const cy = CH * 0.5;
    const bodyY = cy + 60;
    const headY = cy - 48;
    const armsY = bodyY - 54;
    const armH = 74;
    const armX = 30 * bw;
    return {
      ears: { x: cx + part('ears').dx, y: headY - 38 * hs + part('ears').dy, rx: 66 * esp * hs, ry: 46 * es * hs },
      head: { x: cx + part('head').dx, y: headY + part('head').dy, rx: 74 * hs, ry: 66 * hs },
      eyes: { x: cx - 30 + part('eyes').dx, y: headY - 6 + part('eyes').dy },
      body: { x: cx + part('body').dx, y: bodyY + part('body').dy, bw },
      leftArm: { x: cx - armX + part('leftArm').dx, y: armsY + part('leftArm').dy, h: armH },
      rightArm: { x: cx + armX + part('rightArm').dx, y: armsY + part('rightArm').dy, h: armH },
      hindLeg: { x: cx - 50 * bw + part('hindLeg').dx, y: bodyY - 12 + part('hindLeg').dy, w: 66, thick: 24 },
      hindPaws: { x: cx + part('hindPaws').dx, y: bodyY + 26 + part('hindPaws').dy },
      tail: { x: cx + 58 * bw + part('tail').dx, y: bodyY - 8 + part('tail').dy, len: 108 * tl },
    };
  }

  function shadow(active: boolean): void {
    if (!ctx) return;
    ctx.shadowColor = active ? 'rgb(217 119 54 / 30%)' : 'rgb(34 24 16 / 14%)';
    ctx.shadowBlur = active ? 18 : 12;
    ctx.shadowOffsetY = active ? 7 : 5;
  }

  function label(x: number, y: number, text: string, active: boolean): void {
    if (!ctx) return;
    ctx.save();
    ctx.font = `${active ? '700' : '500'} 12px system-ui, "PingFang SC", sans-serif`;
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = active ? '#b45309' : 'rgb(255 253 249 / 95%)';
    ctx.strokeStyle = active ? '#b45309' : 'rgb(130 112 96 / 30%)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 11, w, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = active ? '#fff' : '#4a3f36';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  interface Box {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  }

  /**
   * 把部位贴图里「属于这块身体的那片」铺进当前轮廓。
   * 之前按固定倍数放大，纯色看不出问题；带上真花纹后会整体错位，所以改成按轮廓框等比铺。
   */
  function composite(
    key: PartTexKey,
    trace: () => void,
    box: Box,
    placement?: { rotate?: boolean; mirror?: boolean },
  ): void {
    if (!ctx) return;
    const comp = opts.engine.getPart(key)?.compositeCanvas;
    if (!comp || !comp.width || !comp.height) return;
    const spec = PART_TEXTURE_SPECS[key];
    const view = PART_VIEWS[key];
    if (!spec || !view) return;
    const px = (v: number, from: number, to: number, size: number): number =>
      ((v - from) / Math.max(0.0001, to - from)) * size;
    const sx0 = px(view.x0, spec.x0, spec.x1, comp.width);
    const sy0 = px(view.y0, spec.y0, spec.y1, comp.height);
    const sw = px(view.x1, spec.x0, spec.x1, comp.width) - sx0;
    const sh = px(view.y1, spec.y0, spec.y1, comp.height) - sy0;
    if (sw <= 0 || sh <= 0) return;
    const viewW = view.x1 - view.x0;
    const viewH = view.y1 - view.y0;
    const rotate = Boolean(placement?.rotate);
    const kx = rotate ? (box.y1 - box.y0) / viewW : (box.x1 - box.x0) / viewW;
    const ky = rotate ? (box.x1 - box.x0) / viewH : (box.y1 - box.y0) / viewH;
    ctx.save();
    trace();
    ctx.clip();
    ctx.translate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
    if (rotate) ctx.rotate(Math.PI / 2);
    ctx.scale(placement?.mirror ? -kx : kx, ky);
    ctx.translate(-(view.x0 + view.x1) / 2, -(view.y0 + view.y1) / 2);
    ctx.drawImage(comp, sx0, sy0, sw, sh, view.x0, view.y0, viewW, viewH);
    ctx.restore();
  }

  /** 尾巴是沿曲线画的，贴图也按曲线分段铺，尾尖才会落在真正的尾尖上。 */
  function compositeTail(trace: () => void, width: number, curve: (u: number) => { x: number; y: number }): void {
    if (!ctx) return;
    const key: PartTexKey = 'tail';
    const comp = opts.engine.getPart(key)?.compositeCanvas;
    if (!comp || !comp.width || !comp.height) return;
    const spec = PART_TEXTURE_SPECS[key];
    const view = PART_VIEWS[key];
    const sx0 = ((view.x0 - spec.x0) / (spec.x1 - spec.x0)) * comp.width;
    const sy0 = ((view.y0 - spec.y0) / (spec.y1 - spec.y0)) * comp.height;
    const sw = ((view.x1 - view.x0) / (spec.x1 - spec.x0)) * comp.width;
    const sh = ((view.y1 - view.y0) / (spec.y1 - spec.y0)) * comp.height;
    const steps = 24;
    const slice = sw / steps;
    ctx.save();
    trace();
    ctx.clip();
    let prev = curve(0);
    for (let i = 0; i < steps; i += 1) {
      const next = curve((i + 1) / steps);
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.01) {
        ctx.save();
        ctx.translate(prev.x, prev.y);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.drawImage(comp, sx0 + i * slice, sy0, slice + 0.6, sh, -0.8, -width / 2, len + 1.6, width);
        ctx.restore();
      }
      prev = next;
    }
    ctx.restore();
  }

  function drawPart(id: PartId, m: Metrics): void {
    if (!ctx) return;
    const active = hover === id || selected === id;
    const stroke = active ? '#b45309' : 'rgb(92 76 64 / 20%)';
    ctx.save();
    ctx.lineWidth = active ? 2.4 : 1.3;
    ctx.strokeStyle = stroke;

    if (id === 'tail') {
      const p = m.tail;
      const tl = clamp(opts.getSkin().tailLengthScale ?? 1, 0.6, 1.4);
      const r0 = { x: -34, y: 12 };
      const c1 = { x: 4, y: 22 };
      const c2 = { x: 24 * tl, y: -24 };
      const tip = { x: 56 * tl, y: -32 };
      const half = 13;
      const sample = (u: number) => {
        const v = 1 - u;
        return {
          x: v * v * v * r0.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * tip.x,
          y: v * v * v * r0.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * tip.y,
        };
      };
      const tangent = (u: number) => {
        const v = 1 - u;
        return {
          x: 3 * v * v * (c1.x - r0.x) + 6 * v * u * (c2.x - c1.x) + 3 * u * u * (tip.x - c2.x),
          y: 3 * v * v * (c1.y - r0.y) + 6 * v * u * (c2.y - c1.y) + 3 * u * u * (tip.y - c2.y),
        };
      };
      const leftPts: { x: number; y: number }[] = [];
      const rightPts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 20; i += 1) {
        const u = i / 20;
        const q = sample(u);
        const tan = tangent(u);
        const len = Math.max(0.001, Math.hypot(tan.x, tan.y));
        const nx = -tan.y / len;
        const ny = tan.x / len;
        leftPts.push({ x: q.x + nx * half, y: q.y + ny * half });
        rightPts.push({ x: q.x - nx * half, y: q.y - ny * half });
      }
      const tipAng = Math.atan2(tip.y - c2.y, tip.x - c2.x);
      const rootAng = Math.atan2(c1.y - r0.y, c1.x - r0.x);
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, leftPts[0].y);
        for (let i = 1; i < leftPts.length; i += 1) ctx.lineTo(leftPts[i].x, leftPts[i].y);
        ctx.arc(tip.x, tip.y, half, tipAng + Math.PI * 0.5, tipAng - Math.PI * 0.5, true);
        for (let i = rightPts.length - 1; i >= 0; i -= 1) ctx.lineTo(rightPts[i].x, rightPts[i].y);
        ctx.arc(r0.x, r0.y, half, rootAng - Math.PI * 0.5, rootAng + Math.PI * 0.5, true);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(p.x, p.y);
      shadow(active);
      trace();
      ctx.fillStyle = skinColor('tail');
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      compositeTail(trace, 26, sample);
      trace();
      ctx.stroke();
      ctx.restore();
      label(p.x + 12, p.y + 34, tr(part('tail').label), active);
    } else if (id === 'hindLeg') {
      const p = m.hindLeg;
      const len = p.w;
      const r = p.thick / 2;
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(len * 0.45, -r);
        ctx.lineTo(-len * 0.45, -r * 0.88);
        ctx.arc(-len * 0.45, 0, r * 0.88, -Math.PI * 0.5, Math.PI * 0.5, true);
        ctx.lineTo(len * 0.45, r);
        ctx.arc(len * 0.45, 0, r, Math.PI * 0.5, -Math.PI * 0.5, true);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.22);
      shadow(active);
      trace();
      ctx.fillStyle = skinColor('hindLeg');
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.22);
      composite('hindLeg', trace, { x0: -len * 0.45, y0: -r, x1: len * 0.45, y1: r }, { mirror: true });
      trace();
      ctx.stroke();
      ctx.restore();
      label(p.x - 4, p.y + 32, tr(part('hindLeg').label), active);
    } else if (id === 'hindPaws') {
      const p = m.hindPaws;
      for (const side of [-1, 1]) {
        const key: PartTexKey = side < 0 ? 'leftHindPaw' : 'rightHindPaw';
        const cx = side * 24;
        const trace = () => {
          ctx.beginPath();
          ctx.ellipse(cx, 0, 17, 13, 0, 0, Math.PI * 2);
        };
        ctx.save();
        ctx.translate(p.x, p.y);
        shadow(active);
        trace();
        ctx.fillStyle = skinColor('hindPaws');
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(p.x, p.y);
        composite(key, trace, { x0: cx - 17, y0: -13, x1: cx + 17, y1: 13 });
        trace();
        ctx.stroke();
        ctx.restore();
      }
      label(p.x, p.y + 29, tr(part('hindPaws').label), active);
    } else if (id === 'body') {
      const p = m.body;
      const bw = p.bw;
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(-34 * bw, -72);
        ctx.lineTo(34 * bw, -72);
        ctx.quadraticCurveTo(50 * bw, -44, 48 * bw, -10);
        ctx.quadraticCurveTo(44 * bw, 14, 28 * bw, 16);
        ctx.lineTo(-28 * bw, 16);
        ctx.quadraticCurveTo(-44 * bw, 14, -48 * bw, -10);
        ctx.quadraticCurveTo(-50 * bw, -44, -34 * bw, -72);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(p.x, p.y);
      shadow(active);
      trace();
      ctx.fillStyle = skinColor('body');
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      composite('body', trace, { x0: -50 * bw, y0: -74, x1: 50 * bw, y1: 18 });
      trace();
      ctx.stroke();
      ctx.restore();
      label(p.x, p.y + 46, tr(part('body').label), active);
    } else if (id === 'ears') {
      const p = m.ears;
      const s = opts.getSkin();
      const es = clamp(s.earScale ?? 1, 0.55, 1.55);
      const esp = clamp(s.earSpacing ?? 1, 0.7, 1.35);
      for (const side of [-1, 1]) {
        const key: PartTexKey = side < 0 ? 'leftEar' : 'rightEar';
        const bx = side * 44 * esp * clamp(s.headWidth ?? 1, 0.78, 1.32);
        const h = 58 * es;
        const w = 34 * es;
        const trace = () => {
          ctx.beginPath();
          ctx.moveTo(bx - side * w * 0.48, 18);
          ctx.quadraticCurveTo(bx - side * w * 0.26, 18 - h * 0.6, bx + side * w * 0.14, 18 - h);
          ctx.quadraticCurveTo(bx + side * w * 0.4, 18 - h * 0.64, bx + side * w * 0.52, 18);
          ctx.closePath();
        };
        ctx.save();
        ctx.translate(p.x, p.y);
        shadow(active);
        trace();
        ctx.fillStyle = skinColor('ears');
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(p.x, p.y);
        composite(key, trace, { x0: bx - w * 0.55, y0: 16 - h, x1: bx + w * 0.55, y1: 20 });
        trace();
        ctx.stroke();
        ctx.restore();
      }
      label(p.x, p.y - 52 * es, tr(part('ears').label), active);
    } else if (id === 'head') {
      const p = m.head;
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(-p.rx * 0.72, -p.ry * 0.65);
        ctx.quadraticCurveTo(0, -p.ry * 1.2, p.rx * 0.72, -p.ry * 0.65);
        ctx.quadraticCurveTo(p.rx, -p.ry * 0.18, p.rx * 0.92, p.ry * 0.3);
        ctx.quadraticCurveTo(p.rx * 0.6, p.ry * 1.05, 0, p.ry);
        ctx.quadraticCurveTo(-p.rx * 0.6, p.ry * 1.05, -p.rx * 0.92, p.ry * 0.3);
        ctx.quadraticCurveTo(-p.rx, -p.ry * 0.18, -p.rx * 0.72, -p.ry * 0.65);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(p.x, p.y);
      shadow(active);
      trace();
      ctx.fillStyle = skinColor('head');
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      // 头部贴图自带这只猫的五官与花纹，直接铺进来
      composite('head', trace, { x0: -p.rx, y0: -p.ry * 0.95, x1: p.rx, y1: p.ry * 0.92 });
      trace();
      ctx.stroke();
      ctx.restore();
      label(p.x, p.y + p.ry + 16, tr(part('head').label), active);
    } else if (id === 'eyes') {
      const p = m.eyes;
      for (const side of [-1, 1]) {
        const key: PartTexKey = side < 0 ? 'leftIris' : 'rightIris';
        const cx = side * 20;
        const trace = () => {
          ctx.beginPath();
          ctx.ellipse(cx, 0, 15, 13, 0, 0, Math.PI * 2);
        };
        ctx.save();
        ctx.translate(p.x, p.y);
        shadow(active);
        trace();
        ctx.fillStyle = '#f7f1e8';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(p.x, p.y);
        composite(key, trace, { x0: cx - 15, y0: -13, x1: cx + 15, y1: 13 });
        trace();
        ctx.stroke();
        ctx.restore();
      }
      label(p.x, p.y + 30, tr(part('eyes').label), active);
    } else {
      const p = id === 'leftArm' ? m.leftArm : m.rightArm;
      const trace = () => {
        ctx.beginPath();
        const r = 17;
        ctx.moveTo(-r, r);
        ctx.arc(0, r, r, Math.PI, 0, false);
        ctx.lineTo(r * 0.92, p.h - r * 0.6);
        ctx.arc(0, p.h - r * 0.6, r * 0.92, 0, Math.PI, false);
        ctx.closePath();
      };
      ctx.save();
      ctx.translate(p.x, p.y);
      shadow(active);
      trace();
      ctx.fillStyle = skinColor(id);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(p.x, p.y);
      // 手臂贴图沿 +x 长，竖着的胶囊要转 90° 才能让爪套落在下端
      composite(id as PartTexKey, trace, { x0: -17, y0: 0, x1: 17, y1: p.h + 6 }, { rotate: true });
      trace();
      ctx.stroke();
      ctx.restore();
      label(p.x, p.y + p.h + 20, tr(part(id).label), active);
    }
    ctx.restore();
  }

  function drawOverview(): void {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    const m = metrics();
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgb(160 134 112 / 45%)';
    ctx.lineWidth = 1.25;
    const links: [number, number, number, number][] = [
      [m.ears.x, m.ears.y + 8, m.head.x, m.head.y - m.head.ry * 0.75],
      [m.eyes.x + 26, m.eyes.y, m.head.x - 24, m.head.y - 6],
      [m.head.x, m.head.y + m.head.ry * 0.8, m.body.x, m.body.y - 70],
      [m.leftArm.x + 14, m.leftArm.y + 12, m.body.x - 42 * m.body.bw, m.body.y - 44],
      [m.rightArm.x - 14, m.rightArm.y + 12, m.body.x + 42 * m.body.bw, m.body.y - 44],
      [m.hindLeg.x + 22, m.hindLeg.y - 6, m.body.x - 50 * m.body.bw, m.body.y],
      [m.hindPaws.x, m.hindPaws.y - 16, m.body.x, m.body.y + 18],
      [m.tail.x - 16, m.tail.y + 4, m.body.x + 60 * m.body.bw, m.body.y - 2],
    ];
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of links) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();

    for (const id of ['tail', 'hindLeg', 'hindPaws', 'body', 'leftArm', 'rightArm', 'head', 'ears', 'eyes'] as PartId[]) {
      drawPart(id, m);
    }
  }

  interface EditorRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  /** 编辑器里这块贴图真正显示的范围：按 PART_VIEWS 等比放到画布中央。 */
  function editorLayout(key: PartTexKey, width: number, height: number): { rect: EditorRect; view: (typeof PART_VIEWS)[PartTexKey] } {
    const view = PART_VIEWS[key];
    const viewW = Math.max(0.001, view.x1 - view.x0);
    const viewH = Math.max(0.001, view.y1 - view.y0);
    const scale = Math.min((width * 0.86) / viewW, (height * 0.86) / viewH);
    const w = viewW * scale;
    const h = viewH * scale;
    return { rect: { x: (width - w) / 2, y: (height - h) / 2, w, h }, view };
  }

  function traceEditorShape(key: PartTexKey, rect: EditorRect): void {
    if (!editCtx) return;
    const c = editCtx;
    const x0 = rect.x;
    const x1 = rect.x + rect.w;
    const y0 = rect.y;
    const y1 = rect.y + rect.h;
    const cx = rect.x + rect.w * 0.5;
    const cy = rect.y + rect.h * 0.5;
    const rw = rect.w * 0.5;
    const rh = rect.h * 0.5;
    c.beginPath();
    if (key === 'leftEar' || key === 'rightEar') {
      c.moveTo(cx - rw * 0.86, y1);
      c.quadraticCurveTo(cx - rw * 0.48, y0 + rh * 0.58, cx, y0);
      c.quadraticCurveTo(cx + rw * 0.58, y0 + rh * 0.64, cx + rw * 0.86, y1);
      c.quadraticCurveTo(cx, y1 - rh * 0.3, cx - rw * 0.86, y1);
    } else if (key === 'leftIris' || key === 'rightIris' || key === 'leftHindPaw' || key === 'rightHindPaw') {
      c.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    } else if (key === 'leftArm' || key === 'rightArm' || key === 'hindLeg') {
      const r = rect.h * 0.16;
      c.moveTo(x0 + r, cy - r);
      c.lineTo(x1 - r, cy - r);
      c.quadraticCurveTo(x1, cy - r, x1, cy);
      c.quadraticCurveTo(x1, cy + r, x1 - r, cy + r);
      c.lineTo(x0 + r, cy + r);
      c.quadraticCurveTo(x0, cy + r, x0, cy);
      c.quadraticCurveTo(x0, cy - r, x0 + r, cy - r);
    } else if (key === 'tail') {
      c.moveTo(x0, cy + rh * 0.42);
      c.bezierCurveTo(x0 + rw * 0.55, cy + rh * 0.9, cx + rw * 0.72, cy - rh * 0.82, x1, cy - rh * 0.3);
      c.lineTo(x1, cy + rh * 0.1);
      c.bezierCurveTo(cx + rw * 0.56, cy - rh * 0.24, cx - rw * 0.12, cy + rh * 0.24, x0, cy + rh * 0.78);
    } else if (key === 'body') {
      c.moveTo(cx - rw * 0.62, y1);
      c.quadraticCurveTo(cx - rw, y1 - rh * 0.25, cx - rw * 0.82, y0 + rh * 0.45);
      c.quadraticCurveTo(cx - rw * 0.55, y0, cx, y0);
      c.quadraticCurveTo(cx + rw * 0.55, y0, cx + rw * 0.82, y0 + rh * 0.45);
      c.quadraticCurveTo(cx + rw, y1 - rh * 0.25, cx + rw * 0.62, y1);
      c.quadraticCurveTo(cx, y1 - rh * 0.22, cx - rw * 0.62, y1);
    } else {
      c.moveTo(cx - rw * 0.7, cy - rh * 0.55);
      c.quadraticCurveTo(cx, y0, cx + rw * 0.7, cy - rh * 0.55);
      c.quadraticCurveTo(cx + rw, cy - rh * 0.1, cx + rw * 0.9, cy + rh * 0.3);
      c.quadraticCurveTo(cx + rw * 0.55, y1, cx, y1);
      c.quadraticCurveTo(cx - rw * 0.55, y1, cx - rw * 0.9, cy + rh * 0.3);
      c.quadraticCurveTo(cx - rw, cy - rh * 0.1, cx - rw * 0.7, cy - rh * 0.55);
    }
    c.closePath();
  }

  function paintChecker(width: number, height: number, rect?: EditorRect): void {
    if (!editCtx) return;
    const cell = 16;
    const x0 = rect ? rect.x : 0;
    const y0 = rect ? rect.y : 0;
    const x1 = rect ? rect.x + rect.w : width;
    const y1 = rect ? rect.y + rect.h : height;
    for (let y = y0; y < y1; y += cell) {
      for (let x = x0; x < x1; x += cell) {
        editCtx.fillStyle = ((Math.round(x / cell) + Math.round(y / cell)) % 2 === 0) ? '#ffffff' : '#f3efe8';
        editCtx.fillRect(x, y, cell, cell);
      }
    }
  }

  function drawEditor(): void {
    if (!editCtx || !activeTex) return;
    const partData = opts.engine.getPart(activeTex);
    const width = partData?.width ?? 384;
    const height = partData?.height ?? 384;
    if (editCanvas.width !== width) editCanvas.width = width;
    if (editCanvas.height !== height) editCanvas.height = height;
    const spec = PART_TEXTURE_SPECS[activeTex];
    const { rect, view } = editorLayout(activeTex, width, height);
    editCtx.clearRect(0, 0, width, height);
    editCtx.save();
    traceEditorShape(activeTex, rect);
    editCtx.clip();
    paintChecker(width, height, rect);
    editCtx.fillStyle = texSkinColor(activeTex);
    editCtx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const comp = partData?.compositeCanvas;
    if (comp) {
      const sx0 = ((view.x0 - spec.x0) / (spec.x1 - spec.x0)) * comp.width;
      const sy0 = ((view.y0 - spec.y0) / (spec.y1 - spec.y0)) * comp.height;
      const sw = ((view.x1 - view.x0) / (spec.x1 - spec.x0)) * comp.width;
      const sh = ((view.y1 - view.y0) / (spec.y1 - spec.y0)) * comp.height;
      editCtx.drawImage(comp, sx0, sy0, sw, sh, rect.x, rect.y, rect.w, rect.h);
    }
    editCtx.restore();
    traceEditorShape(activeTex, rect);
    editCtx.strokeStyle = 'rgb(92 76 64 / 38%)';
    editCtx.lineWidth = Math.max(1, Math.round(Math.min(width, height) / 150));
    editCtx.stroke();
  }

  function redraw(): void {
    if (activeTex) drawEditor();
    else drawOverview();
  }

  function setTool(next: string): void {
    activeTool = next;
    for (const [id, btn] of toolButtons) btn.classList.toggle('active', id === next);
    edit.classList.toggle('is-picker', next === 'picker');
  }

  function syncSpaces(): void {
    for (const [key, btn] of spaceButtons) btn.classList.toggle('active', key === activeTex);
  }

  function renderSpaces(): void {
    spaceRow.replaceChildren();
    spaceButtons.clear();
    const keys = selected ? part(selected).keys : [];
    spaceRow.hidden = keys.length <= 1;
    for (const key of keys) {
      const btn = el('button', 'we-space');
      btn.type = 'button';
      btn.dataset.space = key;
      btn.textContent = tr(SPACE_LABELS[key] ?? key);
      btn.addEventListener('click', () => {
        if (activeTex === key) return;
        if (opts.engine.getFloatingTransform()) opts.engine.commitFloatingTransform();
        activeTex = key;
        syncSpaces();
        redraw();
      });
      spaceRow.appendChild(btn);
      spaceButtons.set(key, btn);
    }
    syncSpaces();
  }

  function canvasPoint(event: PointerEvent, target: HTMLCanvasElement): { x: number; y: number } {
    const rect = target.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * target.width,
      y: ((event.clientY - rect.top) / rect.height) * target.height,
    };
  }

  function toPartPoint(event: PointerEvent): { x: number; y: number } {
    const tex = canvasPoint(event, editCanvas);
    if (!activeTex) return { x: tex.x, y: tex.y };
    const { rect, view } = editorLayout(activeTex, editCanvas.width, editCanvas.height);
    const u = rect.w > 0 ? (tex.x - rect.x) / rect.w : 0.5;
    const v = rect.h > 0 ? (tex.y - rect.y) / rect.h : 0.5;
    return {
      x: view.x0 + u * (view.x1 - view.x0),
      y: view.y0 + v * (view.y1 - view.y0),
    };
  }

  editCanvas.addEventListener('pointerdown', (event) => {
    if (!activeTex || event.button !== 0) return;
    try {
      editCanvas.setPointerCapture(event.pointerId);
    } catch {
      /* 合成事件拿不到 capture 也能画 */
    }
    const pt = toPartPoint(event);
    if (activeTool === 'bucket') {
      if (opts.engine.floodFillBucket(activeTex, pt, color.value, Number(alpha.value) / 100, 32)) {
        opts.toast(tr('填好一块'));
      }
      redraw();
      return;
    }
    if (activeTool === 'picker') {
      const hex = opts.engine.sampleCompositeHex(activeTex, pt);
      if (hex) {
        color.value = hex;
        opts.toast(tr(`取到 ${hex.toUpperCase()}`));
      }
      return;
    }
    stroke = opts.engine.beginBrushStroke(activeTex, pt, {
      tool: activeTool as BrushToolId,
      color: color.value,
      size: Number(size.value),
      alpha: Number(alpha.value) / 100,
    });
    drawEditor();
    event.preventDefault();
  });

  editCanvas.addEventListener('pointermove', (event) => {
    if (!stroke) return;
    for (const sample of event.getCoalescedEvents?.() ?? [event]) {
      opts.engine.continueBrushStroke(stroke, toPartPoint(sample as PointerEvent), sample.pressure);
    }
    drawEditor();
  });

  const finishStroke = (): void => {
    if (!stroke) return;
    opts.engine.finishBrushStroke(stroke);
    stroke = null;
    redraw();
  };
  editCanvas.addEventListener('pointerup', finishStroke);
  editCanvas.addEventListener('pointercancel', finishStroke);

  async function importImage(): Promise<void> {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file || !activeTex) return;
    try {
      const bitmap = await createImageBitmap(file);
      const partData = opts.engine.getPart(activeTex);
      if (!partData) return;
      const floating = opts.engine.importImageAsLayer(activeTex, bitmap, file.name.replace(/\.[^.]+$/, ''));
      if (!floating) {
        opts.toast(tr('图层放不下了'));
        return;
      }
      opts.engine.updateFloatingTransform({
        cx: partData.width / 2,
        cy: partData.height / 2,
        scaleX: 1,
        scaleY: 1,
        rot: 0,
      });
      opts.engine.commitFloatingTransform();
      opts.toast(tr('图片已铺到这一块'));
      redraw();
    } catch {
      opts.toast(tr('这张图读不出来'));
    }
  }

  function hitTest(event: PointerEvent): PartId | null {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * CW;
    const y = ((event.clientY - rect.top) / rect.height) * CH;
    const m = metrics();
    const tests: { id: PartId; x: number; y: number; rx: number; ry: number }[] = [
      { id: 'eyes', x: m.eyes.x, y: m.eyes.y, rx: 74, ry: 34 },
      { id: 'leftArm', x: m.leftArm.x, y: m.leftArm.y + m.leftArm.h / 2, rx: 34, ry: m.leftArm.h * 0.62 },
      { id: 'rightArm', x: m.rightArm.x, y: m.rightArm.y + m.rightArm.h / 2, rx: 34, ry: m.rightArm.h * 0.62 },
      { id: 'head', x: m.head.x, y: m.head.y, rx: m.head.rx, ry: m.head.ry },
      { id: 'ears', x: m.ears.x, y: m.ears.y - 10, rx: m.ears.rx, ry: m.ears.ry },
      { id: 'hindPaws', x: m.hindPaws.x, y: m.hindPaws.y, rx: 52, ry: 30 },
      { id: 'body', x: m.body.x, y: m.body.y - 24, rx: 96 * m.body.bw, ry: 86 },
      { id: 'hindLeg', x: m.hindLeg.x, y: m.hindLeg.y, rx: 52, ry: 32 },
      { id: 'tail', x: m.tail.x + 12, y: m.tail.y - 6, rx: 72, ry: 46 },
    ];
    for (const test of tests) {
      const dx = (x - test.x) / test.rx;
      const dy = (y - test.y) / test.ry;
      if (dx * dx + dy * dy <= 1.05) return test.id;
    }
    return null;
  }

  stage.addEventListener('pointermove', (event) => {
    if (activeTex) return;
    const hit = hitTest(event);
    if (hit !== hover) {
      hover = hit;
      canvas.style.cursor = hit ? 'pointer' : 'default';
      drawOverview();
    }
  });
  stage.addEventListener('pointerleave', () => {
    if (!hover) return;
    hover = null;
    drawOverview();
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (activeTex || event.button !== 0) return;
    const hit = hitTest(event);
    if (!hit) return;
    event.preventDefault();
    openPart(hit);
  });

  function openPart(id: PartId): void {
    const def = part(id);
    selected = id;
    activeTex = def.keys[0] ?? 'head';
    stage.hidden = true;
    tip.hidden = true;
    quick.hidden = false;
    edit.hidden = false;
    backBtn.hidden = false;
    openBtn.hidden = false;
    editCanvas.width = opts.engine.getPart(activeTex)?.width ?? 384;
    editCanvas.height = opts.engine.getPart(activeTex)?.height ?? 384;
    for (const [key, btn] of pillButtons) btn.classList.toggle('active', key === id);
    quickName.textContent = tr(`当前：${def.label}`);
    renderSpaces();
    setTool(activeTool);
    redraw();
  }

  function backToOverview(): void {
    if (opts.engine.getFloatingTransform()) opts.engine.commitFloatingTransform();
    activeTex = null;
    selected = null;
    hover = null;
    stroke = null;
    canvas.style.cursor = 'default';
    stage.hidden = false;
    tip.hidden = tipDismissed;
    quick.hidden = true;
    edit.hidden = true;
    backBtn.hidden = true;
    openBtn.hidden = true;
    for (const btn of pillButtons.values()) btn.classList.remove('active');
    redraw();
  }

  backBtn.addEventListener('click', backToOverview);
  openBtn.addEventListener('click', () => {
    if (activeTex) opts.onPick(activeTex);
  });

  function tintSelected(): void {
    if (!selected) return;
    let applied = 0;
    for (const key of part(selected).keys) {
      const data = opts.engine.getPart(key);
      if (!data) continue;
      const layer = document.createElement('canvas');
      layer.width = data.width;
      layer.height = data.height;
      const layerCtx = layer.getContext('2d');
      if (!layerCtx) continue;
      layerCtx.fillStyle = quickColor.value;
      layerCtx.fillRect(0, 0, layer.width, layer.height);
      const floating = opts.engine.importImageAsLayer(key, layer, `${tr(part(selected).label)}叠色`);
      if (!floating) continue;
      opts.engine.updateFloatingTransform({
        cx: data.width / 2,
        cy: data.height / 2,
        scaleX: 1,
        scaleY: 1,
        rot: 0,
      });
      opts.engine.commitFloatingTransform();
      const active = opts.engine.getActiveLayer(key);
      if (active) {
        opts.engine.setLayerProp(key, active.id, 'blendMode', 'overlay', true);
        opts.engine.setLayerProp(key, active.id, 'opacity', Number(quickStrength.value) / 100, true);
      }
      applied += 1;
    }
    if (!applied) {
      opts.toast(tr('图层放不下了'));
      return;
    }
    opts.toast(tr('已叠上一遍颜色'));
    redraw();
  }

  function clearSelected(): void {
    if (!selected) return;
    let cleared = false;
    for (const key of part(selected).keys) {
      if (opts.engine.resetPartLook(key, opts.getSkin())) cleared = true;
    }
    if (!cleared) return;
    opts.toast(tr('这块已恢复原样'));
    redraw();
  }

  onLangChange(() => {
    for (const def of PARTS) {
      pillButtons.get(def.id)!.textContent = tr(def.label);
    }
    title.textContent = tr('拆开看');
    sub.textContent = tr('点任意部位进编辑，直接画 / 叠色 / 清空');
    backBtn.textContent = tr('← 返回拆件');
    openBtn.textContent = tr('完整画板');
    tipText.textContent = tr('点任意部位直接画 · 虚线表示部位之间的连接');
    tipClose.setAttribute('aria-label', tr('收起提示'));
    for (const tool of EDIT_TOOLS) toolButtons.get(tool.id)!.textContent = tr(tool.label);
    colorField.firstChild!.textContent = tr('颜色');
    sizeField.firstChild!.textContent = tr('笔尖');
    alphaField.firstChild!.textContent = tr('浓淡');
    importBtn.textContent = tr('+ 导入图片');
    clearBtn.textContent = tr('清空这块');
    tintBtn.textContent = tr('叠上颜色');
    clearQuickBtn.textContent = tr('清空整组');
    editBtn.textContent = tr('画板精修');
    quickColorLabel.firstChild!.textContent = tr('叠色');
    quickStrengthLabel.firstChild!.textContent = tr('强度');
    for (const [key, btn] of spaceButtons) btn.textContent = tr(SPACE_LABELS[key] ?? key);
    editHint.textContent = tr('在透明纸上直接画；改动只影响这一块，返回后总览和预览同步刷新');
    foot.textContent = tr('12 块部位 · 部位贴图只影响自己那块，其他块保持原样');
    if (selected) quickName.textContent = tr(`当前：${part(selected).label}`);
    translateDom(root);
    redraw();
  });

  function refresh(): void {
    redraw();
  }

  setTool('pen');
  translateDom(root);
  refresh();
  return { root, refresh };
}
