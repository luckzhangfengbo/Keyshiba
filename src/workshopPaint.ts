import {
  MAX_LAYERS,
  PIXEL_BLEND_MODES,
  PixelLayerEngine,
  texToPart,
} from './pixelLayers.ts';
import type { BrushToolId, PartTexKey, PixelBlendMode } from './pixelLayers.ts';
import { PART_TEXTURE_SPECS } from './kurocatSpec.ts';
import type { CatSkinConfig } from './catSkins.ts';
import { confirmAction } from './workshopConfirm.ts';

/**
 * 拆件画板：左侧部位总览、中间单部位画布、右侧图层抽屉。
 * 画笔/填色/吸管/镜像/选区浮动都来自 PixelLayerEngine，这里只负责交互与呈现。
 */

type ToolId = BrushToolId | 'bucket' | 'picker';

const PART_GROUPS: { title: string; parts: [PartTexKey, string][] }[] = [
  { title: '头与脸', parts: [['head', '头'], ['leftIris', '左眼'], ['rightIris', '右眼']] },
  { title: '耳朵', parts: [['leftEar', '左耳'], ['rightEar', '右耳']] },
  { title: '身体', parts: [['body', '身体'], ['hindLeg', '后腿']] },
  { title: '手臂', parts: [['leftArm', '左臂'], ['rightArm', '右臂']] },
  { title: '爪与尾', parts: [['leftHindPaw', '左爪'], ['rightHindPaw', '右爪'], ['tail', '尾巴']] },
];

const TOOLS: { id: ToolId; label: string; icon: string; brush: boolean }[] = [
  { id: 'pen', label: '铅笔', icon: 'pen', brush: true },
  { id: 'calligraphy', label: '毛笔', icon: 'brush', brush: true },
  { id: 'soft', label: '柔边', icon: 'soft', brush: true },
  { id: 'airbrush', label: '喷枪', icon: 'airbrush', brush: true },
  { id: 'smudge', label: '涂抹', icon: 'smudge', brush: true },
  { id: 'eraser', label: '橡皮', icon: 'eraser', brush: true },
  { id: 'bucket', label: '填色', icon: 'bucket', brush: false },
  { id: 'picker', label: '吸管', icon: 'picker', brush: false },
];

const ICON_PATHS: Record<string, string> = {
  pen: '<path d="M4 16l1-3 8-8 3 3-8 8-4 0z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  brush: '<path d="M13 3.5c1.8 1.8 1.8 3.8 0 5.6L7.6 14.5 4 15.5l1-3.6 5.4-5.4c1.8-1.8 3.8-1.8 5.6-3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  soft: '<circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="10" cy="10" r="3" fill="currentColor" opacity=".35"/>',
  airbrush: '<path d="M10 4v12M5.5 7.5l9 5M14.5 7.5l-9 5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/>',
  smudge: '<path d="M3.5 13.5c3-.6 4-4.2 6.2-4.2 2.1 0 2.2 3.4 6.3 2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  eraser: '<path d="M4.5 14.5l5-9.5 6.5 3.6-2.8 5.9-8.7 0z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  bucket: '<path d="M6.5 9.5l4.5-5 5.5 5.5-4.5 4.5-5.5-5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M4.5 16.5h11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  picker: '<path d="M13.5 3.5l3 3-6.7 6.7-4 1 1-4 6.7-6.7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  undo: '<path d="M7.5 6 4 9.5 7.5 13M4.5 9.5h6.5a4 4 0 1 1 0 8H8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  redo: '<path d="M12.5 6 16 9.5 12.5 13M15.5 9.5H9a4 4 0 1 0 0 8h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  eye: '<path d="M2.5 10S5.5 5.5 10 5.5 17.5 10 17.5 10 14.5 14.5 10 14.5 2.5 10 2.5 10z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="10" cy="10" r="2" fill="currentColor"/>',
  eyeOff: '<path d="M3 3l14 14M2.5 10S5.5 5.5 10 5.5c1.9 0 3.6.8 4.9 1.7M17.5 10s-3 4.5-7.5 4.5c-1.9 0-3.6-.8-4.9-1.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  plus: '<path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  copy: '<rect x="7" y="7" width="9" height="9" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M12.5 4.5h-8v8" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  trash: '<path d="M4.5 6.5h11M8 6.5V4.5h4v2M6 6.5l.8 9h6.4l.8-9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  up: '<path d="M10 15V5M5.5 9.5 10 5l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  down: '<path d="M10 5v10M5.5 10.5 10 15l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  merge: '<path d="M10 4v7M6.5 8 10 11.5 13.5 8M4.5 15.5h11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  mirror: '<path d="M10 3v14" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 2"/><path d="M7.5 6.5 3.5 10l4 3.5M12.5 6.5 16.5 10l-4 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  reset: '<path d="M4.5 10a5.5 5.5 0 1 1 1.8 4.1M4.5 6v4h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  image: '<rect x="3.5" y="4.5" width="13" height="11" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M4.5 13l3.2-3.2 2.6 2.6 2.2-2.2 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12.6" cy="7.8" r="1.1" fill="currentColor"/>',
  check: '<path d="M4.5 10.5 8 14l7.5-8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
};

function icon(name: string): string {
  return `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">${ICON_PATHS[name] ?? ''}</svg>`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function iconButton(label: string, iconName: string, className = 'wp-icon-btn'): HTMLButtonElement {
  const btn = el('button', className);
  btn.type = 'button';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = icon(iconName);
  return btn;
}

export interface PaintStudioOptions {
  getSkin: () => CatSkinConfig;
  toast: (message: string) => void;
  /** 工程里存了皮肤时回填，保持画板与预览一致。 */
  onRestoreSkin?: (skin: Record<string, unknown>) => void;
}

export interface PaintStudio {
  root: HTMLElement;
  engine: PixelLayerEngine;
  start: () => Promise<void>;
  refresh: () => void;
  /** 供拆件舞台/其他入口直接跳到某个部位的画板。 */
  selectPart: (key: PartTexKey) => void;
}

export function createPaintStudio(opts: PaintStudioOptions): PaintStudio {
  const engine = new PixelLayerEngine();
  let activePart: PartTexKey = 'head';
  let tool: ToolId = 'calligraphy';
  let color = '#3a2c22';
  let brushSize = 6;
  let alpha = 100;
  let tolerance = 32;
  let mirrored = false;
  let zoom = 1;
  let session: ReturnType<PixelLayerEngine['beginBrushStroke']> = null;
  let floatDrag: { x: number; y: number; cx: number; cy: number } | null = null;
  let opacityDragging = false;

  const root = el('section', 'wp-studio');
  root.setAttribute('aria-label', '拆件画板');

  // ---------- 左侧：部位总览 ----------
  const rail = el('div', 'wp-parts');
  const railHead = el('div', 'wp-parts-head');
  railHead.append(el('span', 'wp-parts-title'));
  railHead.firstElementChild!.textContent = '部位';
  const railHint = el('span', 'wp-parts-hint');
  railHint.textContent = '12 块';
  railHead.appendChild(railHint);
  rail.appendChild(railHead);
  const thumbButtons = new Map<PartTexKey, HTMLButtonElement>();
  for (const group of PART_GROUPS) {
    const groupEl = el('div', 'wp-part-group');
    const title = el('div', 'wp-part-group-title');
    title.textContent = group.title;
    groupEl.appendChild(title);
    const grid = el('div', 'wp-part-grid');
    for (const [key, label] of group.parts) {
      const btn = el('button', 'wp-part');
      btn.type = 'button';
      btn.dataset.part = key;
      btn.title = `${label}画板`;
      const thumb = el('canvas', 'wp-part-thumb');
      thumb.width = 56;
      thumb.height = 56;
      const name = el('span', 'wp-part-name');
      name.textContent = label;
      btn.append(thumb, name);
      btn.addEventListener('click', () => selectPart(key));
      grid.appendChild(btn);
      thumbButtons.set(key, btn);
    }
    groupEl.appendChild(grid);
    rail.appendChild(groupEl);
  }

  // ---------- 中间：工具条 + 画布 ----------
  const board = el('div', 'wp-board');

  const toolbar = el('div', 'wp-tools');
  const toolRow = el('div', 'wp-tool-row');
  const toolButtons = new Map<ToolId, HTMLButtonElement>();
  for (const item of TOOLS) {
    const btn = iconButton(item.label, item.icon, 'wp-tool');
    btn.dataset.tool = item.id;
    btn.addEventListener('click', () => setTool(item.id));
    toolRow.appendChild(btn);
    toolButtons.set(item.id, btn);
  }
  const divider = el('span', 'wp-divider');
  toolRow.appendChild(divider);

  const mirrorBtn = iconButton('左右对称', 'mirror', 'wp-tool');
  mirrorBtn.addEventListener('click', () => {
    mirrored = !mirrored;
    mirrorBtn.classList.toggle('active', mirrored);
    mirrorBtn.setAttribute('aria-pressed', mirrored ? 'true' : 'false');
  });
  mirrorBtn.setAttribute('aria-pressed', 'false');
  toolRow.appendChild(mirrorBtn);

  const undoBtn = iconButton('撤销', 'undo', 'wp-tool');
  undoBtn.addEventListener('click', () => {
    if (engine.undo()) opts.toast('已撤销');
  });
  const redoBtn = iconButton('重做', 'redo', 'wp-tool');
  redoBtn.addEventListener('click', () => {
    if (engine.redo()) opts.toast('已重做');
  });
  toolRow.append(undoBtn, redoBtn);

  const resetBtn = iconButton('铺皮肤底色', 'reset', 'wp-tool');
  resetBtn.addEventListener('click', () => {
    // 可撤销，且不会把其它图层的手绘从预览/导出里摘掉（问题 9）
    engine.rebaseFromSkin(opts.getSkin());
    opts.toast('已按当前毛色铺底');
  });
  toolRow.appendChild(resetBtn);

  const importBtn = iconButton('导入图片到当前图层', 'image', 'wp-tool');
  const imageInput = el('input');
  imageInput.type = 'file';
  imageInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
  imageInput.hidden = true;
  importBtn.addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    imageInput.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || '导入图片';
      if (!engine.importImageAsLayer(activePart, image, name)) opts.toast('图层放不下这张图了');
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      opts.toast('这张图片读不出来');
    };
    image.src = url;
  });
  toolRow.append(importBtn, imageInput);

  const settingsRow = el('div', 'wp-tool-row wp-tool-settings');
  const colorWrap = el('label', 'wp-color');
  const colorInput = el('input');
  colorInput.type = 'color';
  colorInput.value = color;
  colorInput.setAttribute('aria-label', '画笔颜色');
  colorInput.addEventListener('input', () => {
    color = colorInput.value;
  });
  colorWrap.appendChild(colorInput);

  const sizeWrap = el('label', 'wp-slider');
  const sizeLabel = el('span', 'wp-slider-label');
  sizeLabel.textContent = '笔尖 6';
  const sizeInput = el('input');
  sizeInput.type = 'range';
  sizeInput.min = '1';
  sizeInput.max = '40';
  sizeInput.step = '1';
  sizeInput.value = String(brushSize);
  sizeInput.addEventListener('input', () => {
    brushSize = Number(sizeInput.value);
    sizeLabel.textContent = `笔尖 ${brushSize}`;
  });
  sizeWrap.append(sizeLabel, sizeInput);

  const alphaWrap = el('label', 'wp-slider');
  const alphaLabel = el('span', 'wp-slider-label');
  alphaLabel.textContent = '浓淡 100%';
  const alphaInput = el('input');
  alphaInput.type = 'range';
  alphaInput.min = '5';
  alphaInput.max = '100';
  alphaInput.step = '5';
  alphaInput.value = String(alpha);
  alphaInput.addEventListener('input', () => {
    alpha = Number(alphaInput.value);
    alphaLabel.textContent = `浓淡 ${alpha}%`;
  });
  alphaWrap.append(alphaLabel, alphaInput);

  const tolWrap = el('label', 'wp-slider wp-slider-tol');
  const tolLabel = el('span', 'wp-slider-label');
  tolLabel.textContent = '容差 32';
  const tolInput = el('input');
  tolInput.type = 'range';
  tolInput.min = '0';
  tolInput.max = '120';
  tolInput.step = '4';
  tolInput.value = String(tolerance);
  tolInput.addEventListener('input', () => {
    tolerance = Number(tolInput.value);
    tolLabel.textContent = `容差 ${tolerance}`;
  });
  tolWrap.append(tolLabel, tolInput);

  settingsRow.append(colorWrap, sizeWrap, alphaWrap, tolWrap);
  toolbar.append(toolRow, settingsRow);
  board.appendChild(toolbar);

  const floatBar = el('div', 'wp-float-bar');
  floatBar.hidden = true;
  const floatMeta = el('span', 'wp-float-meta');
  floatMeta.textContent = '浮动图片';
  const floatScaleLabel = el('span', 'wp-float-label');
  const floatScale = el('input');
  floatScale.type = 'range';
  floatScale.min = '5';
  floatScale.max = '400';
  floatScale.step = '5';
  floatScale.setAttribute('aria-label', '浮动图片缩放');
  const floatRotLabel = el('span', 'wp-float-label');
  const floatRot = el('input');
  floatRot.type = 'range';
  floatRot.min = '-180';
  floatRot.max = '180';
  floatRot.step = '5';
  floatRot.setAttribute('aria-label', '浮动图片旋转');
  floatScale.addEventListener('input', () => {
    const scale = Number(floatScale.value) / 100;
    engine.updateFloatingTransform({ scaleX: scale, scaleY: scale });
    floatScaleLabel.textContent = `${floatScale.value}%`;
  });
  floatRot.addEventListener('input', () => {
    engine.updateFloatingTransform({ rot: (Number(floatRot.value) * Math.PI) / 180 });
    floatRotLabel.textContent = `${floatRot.value}°`;
  });
  const floatBgBtn = iconButton('去白底', 'reset', 'wp-icon-btn');
  floatBgBtn.addEventListener('click', () => {
    if (engine.removeFloatingWhiteBg()) opts.toast('已去掉相近底色');
  });
  const floatOkBtn = iconButton('贴到图层', 'check', 'wp-icon-btn wp-float-ok');
  floatOkBtn.addEventListener('click', () => {
    if (engine.commitFloatingTransform()) opts.toast('已贴到图层');
  });
  const floatCancelBtn = iconButton('取消浮动图片', 'close', 'wp-icon-btn');
  floatCancelBtn.addEventListener('click', () => {
    if (engine.cancelFloatingTransform()) opts.toast('已取消');
  });
  floatBar.append(floatMeta, floatScaleLabel, floatScale, floatRotLabel, floatRot, floatBgBtn, floatOkBtn, floatCancelBtn);
  board.appendChild(floatBar);

  const canvasWrap = el('div', 'wp-canvas-wrap');
  const canvas = el('canvas', 'wp-canvas');
  canvas.width = PART_TEXTURE_SPECS[activePart].width;
  canvas.height = PART_TEXTURE_SPECS[activePart].height;
  canvasWrap.appendChild(canvas);
  board.appendChild(canvasWrap);

  const boardFoot = el('div', 'wp-board-foot');
  const partInfo = el('span', 'wp-board-info');
  const zoomOut = iconButton('缩小', 'down', 'wp-icon-btn wp-zoom-btn');
  const zoomLabel = el('button', 'wp-zoom-label');
  zoomLabel.type = 'button';
  zoomLabel.title = '恢复适应大小';
  const zoomIn = iconButton('放大', 'up', 'wp-icon-btn wp-zoom-btn');
  zoomOut.addEventListener('click', () => setZoom(zoom - 0.2));
  zoomIn.addEventListener('click', () => setZoom(zoom + 0.2));
  zoomLabel.addEventListener('click', () => fitZoom());
  boardFoot.append(partInfo, zoomOut, zoomLabel, zoomIn);
  board.appendChild(boardFoot);

  // ---------- 右侧：图层抽屉 ----------
  const layersPane = el('aside', 'wp-layers');
  const layersHead = el('div', 'wp-layers-head');
  const layersTitle = el('span', 'wp-layers-title');
  layersTitle.textContent = '图层';
  const layersCount = el('span', 'wp-layers-count');
  layersHead.append(layersTitle, layersCount);
  layersPane.appendChild(layersHead);

  const layerActions = el('div', 'wp-layer-actions');
  const addBtn = iconButton('新建图层', 'plus', 'wp-icon-btn');
  const dupBtn = iconButton('复制图层', 'copy', 'wp-icon-btn');
  const upBtn = iconButton('上移一层', 'up', 'wp-icon-btn');
  const downBtn = iconButton('下移一层', 'down', 'wp-icon-btn');
  const mergeBtn = iconButton('向下合并', 'merge', 'wp-icon-btn');
  const delBtn = iconButton('删除图层', 'trash', 'wp-icon-btn');
  layerActions.append(addBtn, dupBtn, upBtn, downBtn, mergeBtn, delBtn);
  layersPane.appendChild(layerActions);

  addBtn.addEventListener('click', () => {
    if (!engine.addLayer(activePart)) opts.toast(`最多 ${MAX_LAYERS} 层`);
  });
  dupBtn.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.duplicateLayer(activePart, layer.id);
  });
  upBtn.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.moveLayer(activePart, layer.id, 1);
  });
  downBtn.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.moveLayer(activePart, layer.id, -1);
  });
  mergeBtn.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer && !engine.mergeLayerDown(activePart, layer.id)) opts.toast('最底层没法再合并');
  });
  delBtn.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (!layer) return;
    void confirmAction(`删除图层「${layer.name}」？`).then((ok) => {
      if (ok) engine.deleteLayer(activePart, layer.id);
    });
  });

  const layerList = el('div', 'wp-layer-list');
  layersPane.appendChild(layerList);

  const layerProps = el('div', 'wp-layer-props');
  const opacityLine = el('label', 'wp-prop-line');
  const opacityLabel = el('span', 'wp-prop-label');
  opacityLabel.textContent = '不透明度';
  const opacityInput = el('input');
  opacityInput.type = 'range';
  opacityInput.min = '0';
  opacityInput.max = '100';
  opacityInput.step = '1';
  opacityLine.append(opacityLabel, opacityInput);
  opacityInput.addEventListener('pointerdown', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.pushUndo(activePart, '修改不透明度');
    opacityDragging = true;
  });
  opacityInput.addEventListener('input', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.setLayerProp(activePart, layer.id, 'opacity', Number(opacityInput.value) / 100, opacityDragging);
  });
  opacityInput.addEventListener('change', () => {
    opacityDragging = false;
  });

  const blendLine = el('label', 'wp-prop-line');
  const blendLabel = el('span', 'wp-prop-label');
  blendLabel.textContent = '混合';
  const blendSelect = el('select');
  for (const mode of PIXEL_BLEND_MODES) {
    const option = el('option');
    option.value = mode.id;
    option.textContent = mode.label;
    blendSelect.appendChild(option);
  }
  blendSelect.addEventListener('change', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.setLayerProp(activePart, layer.id, 'blendMode', blendSelect.value as PixelBlendMode);
  });
  blendLine.append(blendLabel, blendSelect);

  const toggleLine = el('div', 'wp-prop-line wp-prop-toggles');
  const clipToggle = el('button', 'wp-toggle');
  clipToggle.type = 'button';
  clipToggle.textContent = '剪贴';
  clipToggle.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (!layer) return;
    if (!engine.setLayerProp(activePart, layer.id, 'clipToBelow', !layer.clipToBelow)) {
      opts.toast('最底层不能剪贴');
    }
  });
  const lockToggle = el('button', 'wp-toggle');
  lockToggle.type = 'button';
  lockToggle.textContent = '锁透明';
  lockToggle.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.setLayerProp(activePart, layer.id, 'alphaLock', !layer.alphaLock);
  });
  const clearTile = el('button', 'wp-toggle');
  clearTile.type = 'button';
  clearTile.textContent = '清空本层';
  clearTile.addEventListener('click', () => {
    const layer = engine.getActiveLayer(activePart);
    if (layer) engine.clearLayer(activePart, layer.id);
  });
  toggleLine.append(clipToggle, lockToggle, clearTile);
  layerProps.append(opacityLine, blendLine, toggleLine);
  layersPane.appendChild(layerProps);

  root.append(rail, board, layersPane);

  // ---------- 画布绘制 ----------
  let drawTicket = 0;
  function scheduleDraw(): void {
    if (drawTicket) return;
    drawTicket = requestAnimationFrame(() => {
      drawTicket = 0;
      draw();
      updateHistoryButtons();
    });
  }

  function draw(): void {
    const part = engine.getPart(activePart);
    if (!part) return;
    if (canvas.width !== part.width || canvas.height !== part.height) {
      canvas.width = part.width;
      canvas.height = part.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, part.width, part.height);
    ctx.drawImage(part.compositeCanvas, 0, 0);
    canvas.style.width = `${Math.round(part.width * zoom)}px`;
  }

  function drawThumbs(): void {
    for (const [key, btn] of thumbButtons) {
      const part = engine.getPart(key);
      const thumb = btn.querySelector('canvas');
      if (!part || !thumb) continue;
      const ctx = thumb.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, thumb.width, thumb.height);
      const scale = Math.min(thumb.width / part.width, thumb.height / part.height);
      const w = part.width * scale;
      const h = part.height * scale;
      ctx.drawImage(part.compositeCanvas, (thumb.width - w) / 2, (thumb.height - h) / 2, w, h);
      btn.classList.toggle('has-art', Boolean(engine.getLiveTextures()[key]));
    }
  }

  function fitZoom(): void {
    const part = engine.getPart(activePart);
    if (!part) return;
    const available = Math.max(240, canvasWrap.clientWidth - 48);
    const heightAvailable = Math.max(240, canvasWrap.clientHeight - 24);
    zoom = Math.min(available / part.width, heightAvailable / part.height, 1.6);
    zoom = Math.max(0.3, Math.round(zoom * 20) / 20);
    applyZoom();
  }

  function setZoom(next: number): void {
    zoom = Math.max(0.2, Math.min(3, Math.round(next * 20) / 20));
    applyZoom();
  }

  function applyZoom(): void {
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    const part = engine.getPart(activePart);
    if (part) {
      canvas.style.width = `${Math.round(part.width * zoom)}px`;
      canvas.style.height = `${Math.round(part.height * zoom)}px`;
    }
    draw();
  }

  function selectPart(key: PartTexKey): void {
    if (session) {
      engine.finishBrushStroke(session);
      session = null;
    }
    activePart = key;
    for (const [partKey, btn] of thumbButtons) btn.classList.toggle('active', partKey === key);
    const label = PART_GROUPS.flatMap((group) => group.parts).find(([partKey]) => partKey === key)?.[1] ?? key;
    const spec = PART_TEXTURE_SPECS[key];
    partInfo.textContent = `${label} · ${spec.width} × ${spec.height}`;
    renderLayers();
    syncFloatBar();
    fitZoom();
  }

  function setTool(next: ToolId): void {
    tool = next;
    for (const [id, btn] of toolButtons) btn.classList.toggle('active', id === next);
    const isBrush = TOOLS.find((item) => item.id === next)?.brush ?? false;
    root.classList.toggle('is-fill', next === 'bucket');
    root.classList.toggle('is-picker', next === 'picker');
    root.classList.toggle('is-brush', isBrush);
    tolWrap.hidden = next !== 'bucket';
  }

  // ---------- 指针交互 ----------
  function toTexPoint(event: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function toPartPoint(event: PointerEvent): { x: number; y: number } {
    const tex = toTexPoint(event);
    return texToPart(activePart, tex.x, tex.y);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 触控笔/合成事件可能拿不到捕获权，继续画就行
    }
    const pt = toPartPoint(event);
    const floating = engine.getFloatingTransform();
    if (floating && floating.texKey === activePart) {
      const tex = toTexPoint(event);
      floatDrag = { x: tex.x, y: tex.y, cx: floating.cx, cy: floating.cy };
      root.classList.add('is-float-drag');
      event.preventDefault();
      return;
    }
    if (tool === 'bucket') {
      if (engine.floodFillBucket(activePart, pt, color, alpha / 100, tolerance)) opts.toast('填好一块');
      return;
    }
    if (tool === 'picker') {
      const hex = engine.sampleCompositeHex(activePart, pt);
      if (hex) {
        color = hex;
        colorInput.value = hex;
        opts.toast(`取到 ${hex.toUpperCase()}`);
      }
      return;
    }
    session = engine.beginBrushStroke(activePart, pt, {
      tool: tool as BrushToolId,
      color,
      size: brushSize,
      alpha: alpha / 100,
      mirror: mirrored,
    });
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (floatDrag) {
      const tex = toTexPoint(event);
      engine.updateFloatingTransform({
        cx: floatDrag.cx + tex.x - floatDrag.x,
        cy: floatDrag.cy + tex.y - floatDrag.y,
      });
      return;
    }
    if (!session) return;
    const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const samples = coalesced.length ? coalesced : [event];
    for (const sample of samples) {
      engine.continueBrushStroke(session, toPartPoint(sample as PointerEvent), sample.pressure);
    }
  });

  const endStroke = (): void => {
    floatDrag = null;
    root.classList.remove('is-float-drag');
    if (!session) return;
    engine.finishBrushStroke(session);
    session = null;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  canvas.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1));
  }, { passive: false });

  // ---------- 图层列表 ----------
  function renderLayers(): void {
    const layers = engine.getLayers(activePart);
    const active = engine.getActiveLayer(activePart);
    layersCount.textContent = `${layers.length}/${MAX_LAYERS}`;
    layerList.textContent = '';
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const layer = layers[i];
      const row = el('div', 'wp-layer');
      row.dataset.id = layer.id;
      row.classList.toggle('active', layer.id === active?.id);
      row.classList.toggle('is-hidden', !layer.visible);

      const eye = iconButton(layer.visible ? '隐藏图层' : '显示图层', layer.visible ? 'eye' : 'eyeOff', 'wp-eye');
      eye.classList.toggle('off', !layer.visible);
      eye.addEventListener('click', (event) => {
        event.stopPropagation();
        engine.setLayerProp(activePart, layer.id, 'visible', !layer.visible);
      });

      const name = el('input', 'wp-layer-name');
      name.value = layer.name;
      name.maxLength = 28;
      name.setAttribute('aria-label', '图层名');
      name.addEventListener('focus', () => engine.setActiveLayer(activePart, layer.id));
      name.addEventListener('change', () => {
        if (!engine.renameLayer(activePart, layer.id, name.value)) name.value = layer.name;
      });
      name.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') name.blur();
      });

      const badges = el('span', 'wp-layer-badges');
      if (layer.clipToBelow) badges.append(badge('剪'));
      if (layer.alphaLock) badges.append(badge('锁'));
      if (layer.blendMode !== 'normal') badges.append(badge(PIXEL_BLEND_MODES.find((m) => m.id === layer.blendMode)?.label.slice(0, 1) ?? '混'));
      if (layer.opacity < 0.999) badges.append(badge(`${Math.round(layer.opacity * 100)}%`));

      row.append(eye, name, badges);
      row.addEventListener('pointerdown', () => engine.setActiveLayer(activePart, layer.id));
      layerList.appendChild(row);
    }

    if (active) {
      opacityInput.value = String(Math.round(active.opacity * 100));
      blendSelect.value = active.blendMode;
      clipToggle.classList.toggle('active', active.clipToBelow);
      clipToggle.disabled = layers[0]?.id === active.id;
      lockToggle.classList.toggle('active', active.alphaLock);
    } else {
      opacityInput.value = '100';
      blendSelect.value = 'normal';
      clipToggle.classList.remove('active');
      lockToggle.classList.remove('active');
    }
  }

  function badge(text: string): HTMLElement {
    const node = el('span', 'wp-badge');
    node.textContent = text;
    return node;
  }

  function updateHistoryButtons(): void {
    undoBtn.disabled = !engine.canUndo();
    redoBtn.disabled = !engine.canRedo();
  }

  function syncFloatBar(): void {
    const ft = engine.getFloatingTransform();
    const shown = Boolean(ft && ft.texKey === activePart);
    floatBar.hidden = !shown;
    root.classList.toggle('has-float', shown);
    if (!shown || !ft) return;
    const scale = Math.round(ft.scaleX * 100);
    floatScale.value = String(Math.max(5, Math.min(400, scale)));
    floatScaleLabel.textContent = `${floatScale.value}%`;
    const deg = Math.round((ft.rot * 180) / Math.PI);
    floatRot.value = String(deg);
    floatRotLabel.textContent = `${deg}°`;
  }

  function refresh(): void {
    draw();
    drawThumbs();
    renderLayers();
    updateHistoryButtons();
    syncFloatBar();
  }

  let layersTicket = 0;
  engine.onChange((kind) => {
    scheduleDraw();
    if (kind === 'selection' || kind === 'layers') syncFloatBar();
    if (kind === 'layers' || kind === 'layer-select' || kind === 'selection' || kind === 'undo' || kind === 'redo' || kind === 'restore' || kind === 'reset') {
      if (layersTicket) return;
      layersTicket = requestAnimationFrame(() => {
        layersTicket = 0;
        renderLayers();
        drawThumbs();
      });
    }
    if (kind === 'commit' || kind === 'undo' || kind === 'redo' || kind === 'restore') drawThumbs();
  });

  // 键盘快捷键：B 铅笔 / E 橡皮 / G 填色 / I 吸管 / [ ] 笔尖 / Ctrl+Z 撤销
  document.addEventListener('keydown', (event) => {
    if (!root.isConnected || root.offsetParent === null) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.isContentEditable)) return;
    const key = event.key.toLowerCase();
    if (key === 'enter' && engine.hasFloatingTransformFor(activePart)) {
      event.preventDefault();
      if (engine.commitFloatingTransform()) opts.toast('已贴到图层');
      return;
    }
    if (key === 'escape' && engine.hasFloatingTransformFor(activePart)) {
      event.preventDefault();
      engine.cancelFloatingTransform();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) engine.redo();
      else engine.undo();
      return;
    }
    if (key === 'b') setTool('pen');
    else if (key === 'e') setTool('eraser');
    else if (key === 'g') setTool('bucket');
    else if (key === 'i') setTool('picker');
    else if (key === '[') {
      brushSize = Math.max(1, brushSize - 2);
      sizeInput.value = String(brushSize);
      sizeLabel.textContent = `笔尖 ${brushSize}`;
    } else if (key === ']') {
      brushSize = Math.min(40, brushSize + 2);
      sizeInput.value = String(brushSize);
      sizeLabel.textContent = `笔尖 ${brushSize}`;
    }
  });

  // 尺寸变化后重新适应
  let resizeTicket = 0;
  const observer = new ResizeObserver(() => {
    if (resizeTicket) return;
    resizeTicket = requestAnimationFrame(() => {
      resizeTicket = 0;
      if (!root.isConnected || root.clientWidth === 0) return;
      fitZoom();
    });
  });
  observer.observe(canvasWrap);

  async function start(): Promise<void> {
    setTool(tool);
    selectPart(activePart);
    const saved = await engine.loadSavedProject();
    if (saved) {
      await engine.restoreProject(saved);
      if (saved.skin && opts.onRestoreSkin) opts.onRestoreSkin(saved.skin);
      engine.refreshBakedLook(opts.getSkin());
    } else {
      engine.rasterizeFromSkin(opts.getSkin());
    }
    refresh();
    requestAnimationFrame(() => fitZoom());
  }

  return { root, engine, start, refresh, selectPart };
}
