import { tr } from './workshopI18n';
import { getCatBreed } from './catDetect/catBreeds';
import type { CatDetectResult, CatDetectWorkerOut } from './catDetect/types';
import type { SkinRoleOverride } from './catDetect/toSkin';

/**
 * 猫照（照片 → 整只猫属性）。
 *
 * 上传照片后在专用 Web Worker 里异步检测（本地 CLIP 模型 + 调色板分析，
 * 推理不出本机）。检测完成后先展示结果，由用户点「应用到预览」生成皮肤并
 * 刷新实时预览；之后改品种/毛长/主色会即时重应用。「清除」一键回到空态，
 * 并把已应用的猫撤回到应用前的状态。
 */

export interface PhotoApplyPayload {
  result: CatDetectResult;
  /** 人工改选的品种 key。 */
  breedKey?: string;
  /** 人工指定的主色/次色/瞳色。 */
  roleOverride?: SkinRoleOverride;
}

export interface PhotoStudioOptions {
  toast: (message: string) => void;
  /** 检测完成（或人工调整结果）时回调：生成新皮肤并刷新实时预览。 */
  onApplyResult: (payload: PhotoApplyPayload) => void;
  /** 点「清除」时回调：撤回本面板最近一次应用的皮肤（含撤销栈一步）。返回是否撤回成功。 */
  onRevert: () => boolean;
}

export interface PhotoStudio {
  root: HTMLElement;
  refresh: () => void;
}

const MAX_IMAGE_DIM = 640;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = node.className ? `${node.className} ${className}` : className;
  return node;
}

type PanelState = 'empty' | 'analyzing' | 'result' | 'failed';

export function createPhotoStudio(opts: PhotoStudioOptions): PhotoStudio {
  let worker: Worker | null = null;
  let jobId = 0;
  let lastResult: CatDetectResult | null = null;
  let photoName = '';
  let breedKey: string | undefined;
  let roleOverride: SkinRoleOverride | undefined;
  let paletteOnly = false; // 模型不可用时降级：仅按颜色生成
  let resultApplied = false; // 当前展示的识别结果是否已应用到实时预览
  let hasAppliedSkin = false; // 自上次清除以来，本面板是否向预览应用过皮肤

  const root = el('section', 'wf-studio');
  root.setAttribute('aria-label', tr('传猫照生成'));

  // ---- 空态 ----
  const drop = el('div', 'wf-drop');
  const dropTitle = el('p', 'wf-drop-title');
  dropTitle.textContent = tr('拖入或选择一张猫照片');
  const dropSub = el('p', 'wf-hint');
  dropSub.textContent = tr('识别出整只猫的品种、毛长与配色，直接变你的桌宠；照片不出本机。首次使用需下载本地模型（约 85MB）。');
  const choose = el('button', 'ws-btn ws-btn-primary');
  choose.type = 'button';
  choose.textContent = tr('选择照片');
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.hidden = true;
  choose.addEventListener('click', () => fileInput.click());
  drop.addEventListener('click', (event) => {
    if (event.target === choose) return;
    fileInput.click();
  });
  drop.append(dropTitle, dropSub, choose, fileInput);

  // ---- 工作区 ----
  const work = el('div', 'wf-work');
  work.hidden = true;
  const previewWrap = el('div', 'wf-preview-wrap');
  const preview = el('canvas', 'wf-preview');
  preview.width = 320;
  preview.height = 320;
  const statusTip = el('span', 'wf-tip');
  previewWrap.append(preview, statusTip);

  const controls = el('div', 'wf-controls');
  const resultBox = el('div', 'wf-result');
  const breedRow = el('div', 'wf-chip-row');
  const patternRow = el('div', 'wf-chip-row');
  const swatchRow = el('div', 'wf-swatches');
  const swatchHint = el('span', 'ws-hint');
  const actions = el('div', 'wf-actions');
  const applyBtn = el('button', 'ws-btn ws-btn-primary');
  applyBtn.type = 'button';
  applyBtn.textContent = tr('应用到预览');
  applyBtn.hidden = true;
  applyBtn.addEventListener('click', () => {
    applyCurrent(true);
  });
  const change = el('button', 'ws-btn ws-btn-ghost');
  change.type = 'button';
  change.textContent = tr('换一张');
  change.addEventListener('click', () => fileInput.click());
  const retry = el('button', 'ws-btn ws-btn-ghost');
  retry.type = 'button';
  retry.textContent = tr('重新识别');
  retry.hidden = true;
  retry.addEventListener('click', () => {
    if (pendingFile) void startDetect(pendingFile);
  });
  const clear = el('button', 'ws-btn ws-btn-ghost');
  clear.type = 'button';
  clear.textContent = tr('清除');
  clear.hidden = true;
  clear.addEventListener('click', () => {
    const hadApplied = hasAppliedSkin;
    resetPanel();
    if (hadApplied && !opts.onRevert()) {
      opts.toast(tr('预览已被后续修改覆盖，仅清除了猫照面板'));
    }
  });
  const paletteBtn = el('button', 'ws-btn ws-btn-primary');
  paletteBtn.type = 'button';
  paletteBtn.textContent = tr('仅按颜色生成');
  paletteBtn.hidden = true;
  paletteBtn.addEventListener('click', () => {
    if (!lastResult) return;
    opts.onApplyResult({ result: lastResult });
    resultApplied = true;
    hasAppliedSkin = true;
    applyBtn.hidden = true;
  });
  actions.append(change, retry, paletteBtn, applyBtn, clear);
  const failHint = el('span', 'ws-hint');
  failHint.hidden = true;

  controls.append(resultBox, breedRow, patternRow, swatchRow, swatchHint, actions, failHint);
  work.append(previewWrap, controls);
  root.append(drop, work);

  let pendingFile: File | null = null;

  function setState(state: PanelState): void {
    drop.hidden = state !== 'empty';
    work.hidden = state === 'empty';
    resultBox.hidden = state !== 'result';
    retry.hidden = state !== 'failed';
    paletteBtn.hidden = state !== 'failed' || !paletteOnly;
    failHint.hidden = state !== 'failed';
    applyBtn.hidden = state !== 'result' || resultApplied;
    clear.hidden = state === 'empty';
    breedRow.hidden = patternRow.hidden = swatchRow.hidden = swatchHint.hidden = state !== 'result';
  }

  /** 回到上传空态：作废迟到结果、清空面板状态。不撤销已应用到预览的皮肤（由清除回调处理）。 */
  function resetPanel(): void {
    jobId += 1; // 迟到的 Worker 结果直接丢弃
    pendingFile = null;
    lastResult = null;
    breedKey = undefined;
    roleOverride = undefined;
    resultApplied = false;
    hasAppliedSkin = false;
    const pctx = preview.getContext('2d');
    pctx?.clearRect(0, 0, preview.width, preview.height);
    setStatus('');
    setState('empty');
  }

  function setStatus(text: string): void {
    statusTip.textContent = text;
  }

  function ensureWorker(): Worker {
    if (worker) return worker;
    worker = new Worker(new URL('./catDetect/worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (event: MessageEvent<CatDetectWorkerOut>) => {
      const msg = event.data;
      if (msg.jobId !== jobId) return; // 过期任务（换图后迟到的结果）直接丢弃
      if (msg.type === 'progress') {
        if (msg.stage === 'model') {
          const pct = msg.total ? Math.round(((msg.loaded ?? 0) / msg.total) * 100) : 0;
          setStatus(tr('正在下载本地模型（首次）… ') + `${pct}%`);
        } else if (msg.stage === 'vision') {
          setStatus(tr('模型就绪，正在识别…'));
        } else {
          setStatus(tr('正在分析配色…'));
        }
        return;
      }
      if (msg.type === 'error') {
        if (msg.code === 'no-cat') {
          showFailed(tr('没在这张图里找到猫，换一张正面清晰的照片试试'), false);
        } else if (msg.code === 'model-load' || msg.code === 'unsupported') {
          paletteOnly = true;
          showFailed(tr('本地模型没就绪（可能没网或浏览器太旧），可以先用照片配色生成'), true);
        } else {
          showFailed(msg.message || tr('这张图读不出来'), false);
        }
        return;
      }
      // done
      lastResult = msg.result;
      breedKey = undefined;
      roleOverride = undefined;
      resultApplied = false;
      if (msg.result.isCat < 0.5) {
        showFailed(tr('没在这张图里找到猫，换一张正面清晰的照片试试'), false);
        return;
      }
      renderResult();
      setStatus(tr('识别完成，点「应用到预览」生成你的猫'));
    });
    worker.addEventListener('error', () => {
      paletteOnly = true;
      showFailed(tr('本地模型没就绪（可能没网或浏览器太旧），可以先用照片配色生成'), true);
    });
    return worker;
  }

  function showFailed(message: string, offerPalette: boolean): void {
    setState('failed');
    setStatus(offerPalette ? tr('模型未就绪') : tr('识别失败'));
    paletteBtn.hidden = !offerPalette;
    failHint.textContent = message;
  }

  // ---- 结果面板 ----

  function chip(label: string, active: boolean, onClick: () => void): HTMLButtonElement {
    const btn = el('button', 'wf-chip');
    btn.type = 'button';
    btn.textContent = label;
    btn.classList.toggle('active', active);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function renderResult(): void {
    if (!lastResult) return;
    const r = lastResult;
    const effectiveBreed = breedKey ?? r.breed.top.key;

    breedRow.replaceChildren();
    if (r.breed.uncertain) {
      const uncertain = el('span', 'ws-hint');
      uncertain.textContent = tr('品种不太确定，可从下面挑一个更接近的');
      breedRow.append(uncertain);
    }
    const breedCandidates = [r.breed.top, ...r.breed.alternatives];
    for (const candidate of breedCandidates) {
      breedRow.append(
        chip(tr(getCatBreed(candidate.key).zh), candidate.key === effectiveBreed, () => {
          breedKey = candidate.key;
          renderResult();
          applyCurrent();
        }),
      );
    }

    patternRow.replaceChildren();
    const patternLabel = el('span', 'wf-chip static');
    patternLabel.textContent = `${tr('花纹')}：${tr(patternText(r.pattern))}${r.patternConfidence < 0.4 ? tr('（不太确定）') : ''}`;
    patternRow.append(patternLabel);

    swatchRow.replaceChildren();
    swatchHint.textContent = tr('点色块改主色，再点一次还原');
    for (const hex of r.palette.swatches) {
      const swatch = el('button', 'wf-swatch');
      swatch.type = 'button';
      swatch.style.background = hex;
      swatch.title = hex;
      swatch.classList.toggle('active', roleOverride?.fur?.toLowerCase() === hex.toLowerCase());
      swatch.addEventListener('click', () => {
        if (roleOverride?.fur?.toLowerCase() === hex.toLowerCase()) {
          roleOverride = undefined;
        } else {
          roleOverride = { ...roleOverride, fur: hex };
        }
        renderResult();
        applyCurrent();
      });
      swatchRow.append(swatch);
    }
    setState('result');
  }

  function applyCurrent(force = false): void {
    if (!lastResult) return;
    // 未点「应用到预览」前，微调（品种/毛长/色板）只更新面板选择，不写实时预览。
    if (!force && !resultApplied) return;
    opts.onApplyResult({
      result: lastResult,
      breedKey,
      roleOverride,
    });
    resultApplied = true;
    hasAppliedSkin = true;
    applyBtn.hidden = true;
    setStatus(tr('已应用到实时预览，改动会同步更新'));
  }

  // ---- 照片读取与检测 ----

  function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error ?? new Error(tr('这张图读不出来')));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(tr('这张图读不出来')));
      img.src = src;
    });
  }

  function drawThumb(img: HTMLImageElement): ImageData {
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error(tr('浏览器不支持图片处理'));
    ctx.drawImage(img, 0, 0, w, h);
    // 预览小图
    const pctx = preview.getContext('2d');
    if (pctx) {
      pctx.clearRect(0, 0, preview.width, preview.height);
      const cover = Math.max(preview.width / w, preview.height / h);
      const dw = w * cover;
      const dh = h * cover;
      pctx.imageSmoothingEnabled = true;
      pctx.imageSmoothingQuality = 'high';
      pctx.drawImage(canvas, (preview.width - dw) / 2, (preview.height - dh) / 2, dw, dh);
    }
    return ctx.getImageData(0, 0, w, h);
  }

  async function startDetect(file: File): Promise<void> {
    pendingFile = file;
    paletteOnly = false;
    setState('analyzing');
    setStatus(tr('正在读取照片…'));
    retry.hidden = true;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImage(dataUrl);
      const imageData = drawThumb(img);
      jobId += 1;
      const currentJob = jobId;
      const data = new Uint8ClampedArray(imageData.data);
      ensureWorker().postMessage(
        { type: 'start', jobId: currentJob, data, width: imageData.width, height: imageData.height },
        [data.buffer],
      );
    } catch (error) {
      showFailed(error instanceof Error ? error.message : tr('这张图读不出来'), false);
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      opts.toast(tr('请选一张图片（JPG / PNG / WebP）'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      opts.toast(tr('照片太大了（上限 12 MB）'));
      return;
    }
    photoName = file.name.replace(/\.[^.]+$/, '').trim() || tr('猫照片');
    void startDetect(file);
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
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      opts.toast(tr('请选一张图片（JPG / PNG / WebP）'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      opts.toast(tr('照片太大了（上限 12 MB）'));
      return;
    }
    photoName = file.name.replace(/\.[^.]+$/, '').trim() || tr('猫照片');
    void startDetect(file);
  });

  function patternText(pattern: string | null): string {
    switch (pattern) {
      case 'solid':
        return '纯色';
      case 'bicolor':
        return '双色';
      case 'tuxedo':
        return '燕尾';
      case 'tabby':
        return '虎斑';
      case 'calico':
        return '三花';
      case 'siamese':
        return '重点色';
      default:
        return '未知';
    }
  }

  setState('empty');
  void photoName;

  return {
    root,
    refresh: () => {
      if (lastResult) renderResult();
    },
  };
}
