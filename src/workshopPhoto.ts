import { PART_TEXTURE_SPECS } from './kurocatSpec';
import type { PartTexKey, PixelLayerEngine } from './pixelLayers';
import { cutWhiteBackground } from './imageCutout';
import { tr } from './workshopI18n';

/**
 * 传猫照生成（原图直用）。
 *
 * 不搞向量化：把照片按「部位画板」的坐标系摆好、去白底、可选挖眼窗，直接铺成一张图层，
 * 之后就在画板里当普通图层继续补画/擦改；导出时跟其他部位贴图一样进 `.kspet`。
 */

export interface PhotoStudioOptions {
  engine: PixelLayerEngine;
  toast: (message: string) => void;
  /** 应用前确保画板引擎已启动（铺底、贴图都靠它）。 */
  ensureEngine: () => Promise<void>;
  onApplied: (part: PartTexKey) => void;
}

export interface PhotoStudio {
  root: HTMLElement;
  refresh: () => void;
}

type PhotoPart = 'head' | 'body';

const PART_LABELS: Record<PhotoPart, string> = { head: '头', body: '身体' };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function sliderRow(
  label: string,
  min: number,
  max: number,
  step: number,
  value: number,
  onInput: (value: number) => void,
  format: (value: number) => string = (v) => String(Math.round(v)),
): { row: HTMLDivElement; input: HTMLInputElement; readout: HTMLSpanElement } {
  const row = el('div', 'ws-row');
  const name = el('span', 'ws-row-label');
  name.textContent = label;
  const control = el('div', 'ws-row-control');
  const input = el('input', 'ws-range');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.setAttribute('aria-label', label);
  const readout = el('span', 'ws-range-val');
  readout.textContent = format(value);
  input.addEventListener('input', () => {
    const next = Number.parseFloat(input.value);
    readout.textContent = format(next);
    onInput(next);
  });
  control.append(input, readout);
  row.append(name, control);
  return { row, input, readout };
}

export function createPhotoStudio(opts: PhotoStudioOptions): PhotoStudio {
  let image: HTMLImageElement | null = null;
  let imageName = '';
  let part: PhotoPart = 'head';
  let zoom = 1;
  let offsetX = 0;
  let offsetY = 0;
  let cutWhite = true;
  let eyeHoles = false;
  let eyeGap = 0.34;
  let eyeY = 0.44;
  let eyeR = 0.085;
  let raf = 0;
  let dragging: { startX: number; startY: number; baseX: number; baseY: number } | null = null;

  const root = el('section', 'wf-studio');
  root.setAttribute('aria-label', '传猫照生成');

  const drop = el('div', 'wf-drop');
  const dropTitle = el('p', 'wf-drop-title');
  dropTitle.textContent = '拖入或选择一张猫照片';
  const dropSub = el('p', 'wf-hint');
  dropSub.textContent = '正面清晰最好；白底 / 纸底会自动去掉，纯本地处理不上传。';
  const choose = el('button', 'ws-btn ws-btn-primary');
  choose.type = 'button';
  choose.textContent = '选择照片';
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  choose.addEventListener('click', () => fileInput.click());
  drop.addEventListener('click', (event) => {
    if (image || event.target === choose) return;
    fileInput.click();
  });
  drop.append(dropTitle, dropSub, choose, fileInput);

  const work = el('div', 'wf-work');
  work.hidden = true;
  const previewWrap = el('div', 'wf-preview-wrap');
  const preview = el('canvas', 'wf-preview');
  preview.width = 320;
  preview.height = 320;
  const previewTip = el('span', 'wf-tip');
  previewTip.textContent = '拖动平移 · 滚轮缩放';
  previewWrap.append(preview, previewTip);

  const controls = el('div', 'wf-controls');
  const seg = el('div', 'ws-seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', '照片铺到哪个部位');
  const partButtons: Record<PhotoPart, HTMLButtonElement> = { head: el('button', 'ws-seg-btn'), body: el('button', 'ws-seg-btn') };
  for (const key of ['head', 'body'] as PhotoPart[]) {
    const btn = partButtons[key];
    btn.type = 'button';
    btn.textContent = PART_LABELS[key];
    btn.classList.toggle('active', key === part);
    btn.addEventListener('click', () => {
      part = key;
      for (const other of Object.values(partButtons)) other.classList.remove('active');
      btn.classList.add('active');
      syncEyeVisibility();
      scheduleRender();
    });
    seg.appendChild(btn);
  }

  const zoomRow = sliderRow('缩放', 1, 3, 0.01, zoom, (value) => {
    zoom = value;
    scheduleRender();
  }, (value) => `${value.toFixed(2)}×`);
  const xRow = sliderRow('左右', -100, 100, 1, offsetX, (value) => {
    offsetX = value;
    scheduleRender();
  });
  const yRow = sliderRow('上下', -100, 100, 1, offsetY, (value) => {
    offsetY = value;
    scheduleRender();
  });

  const checkRow = el('div', 'wf-checks');
  const whiteLabel = el('label', 'wf-check');
  const whiteBox = el('input');
  whiteBox.type = 'checkbox';
  whiteBox.checked = cutWhite;
  whiteBox.addEventListener('change', () => {
    cutWhite = whiteBox.checked;
    scheduleRender();
  });
  const whiteText = el('span');
  whiteText.textContent = '去白底';
  whiteLabel.append(whiteBox, whiteText);

  const eyeLabel = el('label', 'wf-check');
  const eyeBox = el('input');
  eyeBox.type = 'checkbox';
  eyeBox.checked = eyeHoles;
  eyeBox.addEventListener('change', () => {
    eyeHoles = eyeBox.checked;
    syncEyeVisibility();
    scheduleRender();
  });
  const eyeText = el('span');
  eyeText.textContent = '挖眼窗（让引擎眨眼）';
  eyeLabel.append(eyeBox, eyeText);
  checkRow.append(whiteLabel, eyeLabel);

  const eyeRows = el('div', 'wf-eye-rows');
  const gapRow = sliderRow('眼距', 0.18, 0.5, 0.01, eyeGap, (value) => {
    eyeGap = value;
    scheduleRender();
  });
  const eyeYRow = sliderRow('眼睛高度', 0.28, 0.6, 0.01, eyeY, (value) => {
    eyeY = value;
    scheduleRender();
  });
  const eyeRRow = sliderRow('眼睛大小', 0.05, 0.14, 0.005, eyeR, (value) => {
    eyeR = value;
    scheduleRender();
  });
  eyeRows.append(gapRow.row, eyeYRow.row, eyeRRow.row);

  const actions = el('div', 'wf-actions');
  const change = el('button', 'ws-btn ws-btn-ghost');
  change.type = 'button';
  change.textContent = '换一张';
  change.addEventListener('click', () => fileInput.click());
  const applyBtn = el('button', 'ws-btn ws-btn-primary');
  applyBtn.type = 'button';
  applyBtn.textContent = '铺到画板';
  applyBtn.addEventListener('click', () => void applyPhoto());
  actions.append(change, applyBtn);

  const tailHint = el('span', 'ws-hint');
  tailHint.textContent = '铺完「头」可切到「身体」，调好位置再铺一次，两层都能在画板里改。';

  controls.append(seg, zoomRow.row, xRow.row, yRow.row, checkRow, eyeRows, actions, tailHint);
  work.append(previewWrap, controls);
  root.append(drop, work);

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void loadPhoto(file);
  });

  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('is-drag');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-drag'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('is-drag');
    const file = event.dataTransfer?.files?.[0];
    if (file) void loadPhoto(file);
  });

  preview.addEventListener('pointerdown', (event) => {
    if (!image) return;
    dragging = { startX: event.clientX, startY: event.clientY, baseX: offsetX, baseY: offsetY };
    try {
      preview.setPointerCapture(event.pointerId);
    } catch {
      // 合成事件可能不支持捕获，window 上的监听照样能收尾
    }
  });
  preview.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const rect = preview.getBoundingClientRect();
    if (!rect.width) return;
    const dx = ((event.clientX - dragging.startX) / rect.width) * 100 * 2;
    const dy = ((event.clientY - dragging.startY) / rect.height) * 100 * 2;
    offsetX = clamp(dragging.baseX + dx, -100, 100);
    offsetY = clamp(dragging.baseY + dy, -100, 100);
    xRow.input.value = String(offsetX);
    xRow.readout.textContent = String(Math.round(offsetX));
    yRow.input.value = String(offsetY);
    yRow.readout.textContent = String(Math.round(offsetY));
    scheduleRender();
  });
  const endDrag = (): void => {
    dragging = null;
  };
  preview.addEventListener('pointerup', endDrag);
  preview.addEventListener('pointercancel', endDrag);
  window.addEventListener('pointerup', endDrag);
  preview.addEventListener('pointerleave', () => {
    if (dragging) dragging = null;
  });
  preview.addEventListener(
    'wheel',
    (event) => {
      if (!image) return;
      event.preventDefault();
      zoom = clamp(zoom * (1 - event.deltaY * 0.0012), 1, 3);
      zoomRow.input.value = String(zoom);
      zoomRow.readout.textContent = `${zoom.toFixed(2)}×`;
      scheduleRender();
    },
    { passive: false },
  );

  function syncEyeVisibility(): void {
    eyeRows.hidden = !(part === 'head' && eyeHoles);
    eyeLabel.hidden = part !== 'head';
  }

  async function loadPhoto(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) {
      opts.toast('请选一张图片（JPG / PNG / WebP）');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      opts.toast('照片太大了（上限 12 MB）');
      return;
    }
    try {
      const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          resolve(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error('这张图读不出来'));
        };
        img.src = url;
      });
      image = loaded;
      imageName = file.name.replace(/\.[^.]+$/, '').trim() || '猫照片';
      zoom = 1;
      offsetX = 0;
      offsetY = 0;
      zoomRow.input.value = '1';
      zoomRow.readout.textContent = '1.00×';
      xRow.input.value = '0';
      xRow.readout.textContent = '0';
      yRow.input.value = '0';
      yRow.readout.textContent = '0';
      drop.hidden = true;
      work.hidden = false;
      syncEyeVisibility();
      renderPreview();
      opts.toast(`读进来了：${imageName}`);
    } catch (error) {
      opts.toast(error instanceof Error ? error.message : '这张图读不出来');
    }
  }

  function eyeWindow(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const cx = width / 2;
    const ry = eyeR * width * 0.72;
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + sign * eyeGap * width * 0.5, eyeY * height, eyeR * width, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function compose(): HTMLCanvasElement | null {
    if (!image) return null;
    const spec = PART_TEXTURE_SPECS[part];
    const canvas = el('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const cover = Math.max(spec.width / image.naturalWidth, spec.height / image.naturalHeight);
    const scale = cover * zoom;
    const dw = image.naturalWidth * scale;
    const dh = image.naturalHeight * scale;
    const dx = (spec.width - dw) / 2 + (offsetX / 100) * spec.width * 0.5;
    const dy = (spec.height - dh) / 2 + (offsetY / 100) * spec.height * 0.5;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, dx, dy, dw, dh);
    if (cutWhite) {
      const data = ctx.getImageData(0, 0, spec.width, spec.height);
      cutWhiteBackground(data);
      ctx.putImageData(data, 0, 0);
    }
    if (part === 'head' && eyeHoles) eyeWindow(ctx, spec.width, spec.height);
    return canvas;
  }

  function renderPreview(): void {
    raf = 0;
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, preview.width, preview.height);
    const composed = compose();
    if (!composed) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(composed, 0, 0, preview.width, preview.height);
  }

  function scheduleRender(): void {
    if (raf) return;
    raf = requestAnimationFrame(renderPreview);
  }

  async function applyPhoto(): Promise<void> {
    if (!image) return;
    applyBtn.disabled = true;
    applyBtn.textContent = tr('铺…');
    try {
      await opts.ensureEngine();
      const composed = compose();
      if (!composed) throw new Error('照片没处理成');
      const label = `猫照 · ${PART_LABELS[part]}`;
      const floating = opts.engine.importImageAsLayer(part, composed, label, { removeWhiteBg: false });
      if (!floating) throw new Error('图层放不下了，先合并一些图层再试');
      const spec = PART_TEXTURE_SPECS[part];
      floating.cx = spec.width / 2;
      floating.cy = spec.height / 2;
      floating.scaleX = 1;
      floating.scaleY = 1;
      floating.rot = 0;
      opts.engine.commitFloatingTransform();
      opts.toast(`照片已铺到「${PART_LABELS[part]}」，接着补画就行`);
      opts.onApplied(part);
    } catch (error) {
      opts.toast(error instanceof Error ? error.message : '照片没铺上');
    } finally {
      applyBtn.disabled = false;
      applyBtn.textContent = tr('铺到画板');
    }
  }

  syncEyeVisibility();

  return {
    root,
    refresh: () => {
      if (image) scheduleRender();
    },
  };
}
