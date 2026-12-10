/**
 * 试穿工坊 · dev-only POC 入口（tryon.html）。
 *
 * 双引擎（2D + 3D）实例化范式沿用 outfit-audit.html：
 * 同一份 CatSkinConfig 同时喂给 KeyShibaEngine / KeyShibaEngine3D，套装走 SKIN_SETS。
 * 照片取色只在浏览器内存里完成（FileReader + canvas getImageData），不上传、不落盘、不保存照片。
 */
import { KeyShibaEngine } from './catEngine';
import { KeyShibaEngine3D } from './catEngine3d';
import { BUILTIN_WEB_CATS } from './builtinCats';
import type { CatSkinConfig } from './catSkins';
import { SKIN_SETS } from './petOutfits';
import { buildMcpPrompt, buildStoryTemplate, deriveDetails } from './tryonCards';

interface AuditResult {
  pass: boolean;
  checks: Record<string, boolean>;
  values: Record<string, unknown>;
}

/**
 * 审计/截图钩子。这里用局部断言而不是 declare global：
 * 其他 dev 页面（如 theater.html）也占用 window.__audit / __freeze，全局声明会互相冲突。
 */
interface TryonWindow {
  __ready?: boolean;
  __loadCat?: (config: CatSkinConfig) => void;
  __freeze?: () => void;
  __audit?: () => AuditResult;
}

const tryonWindow = window as unknown as TryonWindow;

type StatusKind = 'ok' | 'warn' | 'err';
type EditableColorKey = 'furColor' | 'eyeColorTop' | 'accentColor';

const DEMO_CAT_ID = 'ragdoll';
const DEFAULT_OUTFIT = 'classic';

const OUTFIT_LABEL: Record<string, string> = {
  classic: '经典 · 灰蓝毛线帽',
  christmas: '圣诞 · 红白围巾',
  halloween: '南瓜之夜 · 女巫帽',
  cny: '新春 · 红金',
  olivia: '奥利维亚 · 粉贝雷',
  striker: '前锋 · 水手帽',
  retro: '复古 · 芥末黄',
  bento: '便当 · 抹茶绿',
  analog: '胶片 · 薄荷蓝',
  abyss: '深海夜航 · 深蓝',
  grape: '葡萄苏打 · 淡紫',
};

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing element #${id}`);
  return node as T;
}

const c2d = el<HTMLCanvasElement>('c2d');
const c3d = el<HTMLCanvasElement>('c3d');
const catSelect = el<HTMLSelectElement>('cat-select');
const outfitSelect = el<HTMLSelectElement>('outfit-select');
const jsonInput = el<HTMLTextAreaElement>('json-input');
const photoInput = el<HTMLInputElement>('photo-input');
const sampleSwatches = el<HTMLDivElement>('sample-swatches');
const cardTitle = el<HTMLHeadingElement>('card-title');
const cardName = el<HTMLSpanElement>('card-name');
const cardId = el<HTMLSpanElement>('card-id');
const nameInput = el<HTMLInputElement>('name-input');
const storyInput = el<HTMLTextAreaElement>('story-input');
const detailsChips = el<HTMLDivElement>('details-chips');
const palette = el<HTMLDivElement>('palette');
const statusEl = el<HTMLDivElement>('status');

const params = new URLSearchParams(location.search);
const TAURI_AVAILABLE =
  typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

const state: {
  config: CatSkinConfig;
  outfitId: string;
  details: string[];
  story: string;
  storyTouched: boolean;
} = {
  config: cloneConfig(BUILTIN_WEB_CATS[0]),
  outfitId: DEFAULT_OUTFIT,
  details: [],
  story: '',
  storyTouched: false,
};

function cloneConfig(config: CatSkinConfig): CatSkinConfig {
  return JSON.parse(JSON.stringify(config)) as CatSkinConfig;
}

function setStatus(message: string, kind: StatusKind = 'ok'): void {
  statusEl.textContent = message;
  statusEl.className = `status${kind === 'ok' ? '' : kind === 'warn' ? ' warn' : ' err'}`;
}

/* ---------------------------------- 引擎 ---------------------------------- */

const engine2d = new KeyShibaEngine(c2d);
const engine3d = new KeyShibaEngine3D(c3d, { embedded: false });
engine2d.start();
engine3d.start();
engine3d.setRenderStyle('3d');

function applyToEngines(): void {
  engine2d.setCatAppearance(state.config.id, state.config);
  engine3d.setCatSkin(state.config);
  engine2d.setPetOutfit(state.outfitId);
  engine3d.setPetOutfit(state.outfitId);
}

/* --------------------------------- 输入解析 -------------------------------- */

function normalizeConfig(raw: unknown): CatSkinConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('不是 JSON 对象');
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) throw new Error('缺少 id');
  if (typeof obj.furColor !== 'string') throw new Error('缺少 furColor');
  if (typeof obj.eyeColorTop !== 'string') throw new Error('缺少 eyeColorTop');
  const config = cloneConfig(obj as unknown as CatSkinConfig);
  config.id = config.id.trim();
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  config.name = name || config.id;
  return config;
}

function readInitial(): { config: CatSkinConfig; outfitId: string } {
  const outfitRaw = params.get('outfit') || '';
  const outfitId = SKIN_SETS.some((s) => s.id === outfitRaw) ? outfitRaw : DEFAULT_OUTFIT;

  const catRaw = params.get('cat');
  if (catRaw) {
    try {
      return { config: normalizeConfig(JSON.parse(catRaw)), outfitId };
    } catch (err) {
      console.warn('[tryon] ?cat 解析失败，回退到内置猫', err);
    }
  }
  const demo = BUILTIN_WEB_CATS.find((c) => c.id === DEMO_CAT_ID) ?? BUILTIN_WEB_CATS[0];
  return { config: cloneConfig(demo), outfitId };
}

/* ---------------------------------- 渲染 ---------------------------------- */

function renderTitle(): void {
  const config = state.config;
  const emoji = cardTitle.querySelector('.emoji');
  if (emoji) emoji.textContent = config.emoji || '🐾';
  cardName.textContent = config.name || config.id;
  cardId.textContent = config.id;
  nameInput.value = config.name || '';
}

function renderChips(): void {
  detailsChips.replaceChildren();
  for (const detail of state.details) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = detail;
    detailsChips.append(chip);
  }
}

function renderPalette(): void {
  const config = state.config;
  const entries: Array<{ label: string; value: string; key?: EditableColorKey }> = [
    { label: '主毛色', value: config.furColor, key: 'furColor' },
    { label: '瞳色', value: config.eyeColorTop, key: 'eyeColorTop' },
    { label: '点缀色', value: config.accentColor || '#F59E42', key: 'accentColor' },
  ];
  if (config.furSecondaryColor) entries.push({ label: '次毛色', value: config.furSecondaryColor });
  if (config.bellyBibColor) entries.push({ label: '围脖', value: config.bellyBibColor });
  if (config.earTipColor) entries.push({ label: '耳尖', value: config.earTipColor });
  if (config.tailColor) entries.push({ label: '尾巴', value: config.tailColor });
  const patternColor =
    config.pattern === 'tabby'
      ? config.stripeColor
      : config.pattern === 'siamese'
        ? config.maskColor
        : config.pattern === 'calico'
          ? config.calicoPatchColor
          : null;
  if (patternColor) entries.push({ label: '花纹', value: patternColor });

  palette.replaceChildren();
  for (const entry of entries) {
    const box = document.createElement('label');
    box.className = 'swatch';

    if (entry.key) {
      const input = document.createElement('input');
      input.type = 'color';
      input.value = toHex6(entry.value);
      input.setAttribute('aria-label', entry.label);
      input.addEventListener('change', () => {
        if (!entry.key) return;
        state.config[entry.key] = input.value;
        applyToEngines();
        renderCard();
        setStatus(`已更新${entry.label}：${input.value}`);
      });
      box.append(input);
    } else {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = entry.value;
      box.append(dot);
    }

    const meta = document.createElement('span');
    meta.className = 'meta';
    const label = document.createElement('b');
    label.textContent = entry.label;
    const code = document.createElement('code');
    code.textContent = entry.value;
    meta.append(label, code);
    box.append(meta);

    palette.append(box);
  }
}

function renderCard(): void {
  state.details = deriveDetails(state.config);
  if (!state.storyTouched) state.story = buildStoryTemplate(state.config, state.details);
  renderTitle();
  storyInput.value = state.story;
  renderChips();
  renderPalette();

  const matched = BUILTIN_WEB_CATS.some((c) => c.id === state.config.id);
  catSelect.value = matched ? state.config.id : '';
  outfitSelect.value = state.outfitId;
}

function loadConfig(config: CatSkinConfig, outfitId = state.outfitId): void {
  state.config = cloneConfig(config);
  state.outfitId = SKIN_SETS.some((s) => s.id === outfitId) ? outfitId : DEFAULT_OUTFIT;
  state.storyTouched = false;
  applyToEngines();
  renderCard();
  jsonInput.value = JSON.stringify(state.config, null, 2);
}

/* -------------------------------- 本地取色 -------------------------------- */

interface ColorCluster {
  r: number;
  g: number;
  b: number;
  n: number;
}

interface SampleResult {
  fur: string;
  eye: string | null;
  palette: string[];
}

function toHex6(color: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((color || '').trim());
  if (!m) return '#000000';
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function saturation(c: { r: number; g: number; b: number }): number {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  return max === 0 ? 0 : (max - min) / max;
}

function colorDistance(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error ?? new Error('读取失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

/** 128×128 缩略图 + 4bit 颜色聚类：主色当毛色，最鲜艳且离毛色够远的当瞳色。 */
function sampleColors(img: HTMLImageElement): SampleResult {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas 2d 不可用');

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error('图片尺寸为 0');
  const scale = Math.max(size / srcW, size / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

  const { data } = ctx.getImageData(0, 0, size, size);
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.n += 1;
    buckets.set(key, bucket);
  }
  if (buckets.size === 0) throw new Error('图片里没有可用像素');

  const clusters: ColorCluster[] = Array.from(buckets.values())
    .map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, n: b.n }))
    .sort((a, b) => b.n - a.n);

  const fur = clusters[0];
  let eye: ColorCluster | null = null;
  let bestScore = 0;
  for (const cluster of clusters.slice(0, 24)) {
    if (cluster.n < fur.n * 0.02) continue;
    const sat = saturation(cluster);
    if (sat < 0.35) continue;
    if (colorDistance(cluster, fur) < 80) continue;
    const score = sat * Math.log2(1 + cluster.n);
    if (score > bestScore) {
      bestScore = score;
      eye = cluster;
    }
  }

  return {
    fur: rgbToHex(fur.r, fur.g, fur.b),
    eye: eye ? rgbToHex(eye.r, eye.g, eye.b) : null,
    palette: clusters.slice(0, 5).map((c) => rgbToHex(c.r, c.g, c.b)),
  };
}

/** 采样只改主毛色/瞳色；其余「原本就跟主色同色」的字段一起跟随，避免半截旧配色。 */
function syncDerivedColors(config: CatSkinConfig, oldFur: string, oldEye: string): void {
  const same = (a: string | undefined, b: string) => Boolean(a) && a!.toLowerCase() === b.toLowerCase();
  if (!config.furSecondaryColor || same(config.furSecondaryColor, oldFur)) config.furSecondaryColor = config.furColor;
  if (!config.eyeColorBottom || same(config.eyeColorBottom, oldEye)) config.eyeColorBottom = config.eyeColorTop;
  if (!config.earOuterColor || same(config.earOuterColor, oldFur)) config.earOuterColor = config.furColor;
  if (!config.tailColor || same(config.tailColor, oldFur)) config.tailColor = config.furColor;
  if (!config.armColor || same(config.armColor, oldFur)) config.armColor = config.furColor;
  if (!config.pawColor || same(config.pawColor, oldFur)) config.pawColor = config.furColor;
}

function renderSampleSwatches(colors: string[]): void {
  sampleSwatches.replaceChildren();
  for (const color of colors) {
    const dot = document.createElement('i');
    dot.style.background = color;
    dot.title = color;
    sampleSwatches.append(dot);
  }
}

async function handlePhoto(file: File): Promise<void> {
  setStatus('正在本地取色…', 'warn');
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(dataUrl);
    const sample = sampleColors(img);

    const oldFur = state.config.furColor;
    const oldEye = state.config.eyeColorTop;
    state.config.furColor = sample.fur;
    state.config.eyeColorTop = sample.eye ?? oldEye;
    syncDerivedColors(state.config, oldFur, oldEye);

    applyToEngines();
    renderCard();
    renderSampleSwatches(sample.palette);
    setStatus(
      sample.eye
        ? `仅本地取色完成：毛色 ${sample.fur} / 瞳色 ${sample.eye}`
        : `仅本地取色完成：毛色 ${sample.fur}（没识别到明显瞳色，已保留原瞳色）`,
      sample.eye ? 'ok' : 'warn',
    );
  } catch (err) {
    setStatus(`取色失败：${String(err)}`, 'err');
  } finally {
    // 清空 input，允许重复选择同一张照片；照片本身不保留任何引用
    photoInput.value = '';
  }
}

/* --------------------------------- 剪贴板 --------------------------------- */

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 权限/非安全上下文：走 textarea 兜底 */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function applyToDesktop(): Promise<void> {
  const config = state.config;
  const exists = config.builtin === true || BUILTIN_WEB_CATS.some((c) => c.id === config.id);
  const json = JSON.stringify(config, null, 2);

  if (!TAURI_AVAILABLE || !exists) {
    const ok = await copyText(json);
    setStatus(
      ok ? `新猫「${config.name}」：已复制 JSON（设置 → 皮肤 → 导入）` : `新猫「${config.name}」：请手动复制 JSON`,
      ok ? 'ok' : 'warn',
    );
    return;
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    try {
      await invoke('update_settings', { catBreed: config.id });
    } catch {
      // 后端 update_settings 需要完整 AppSettings：拉一次当前设置再整体回写
      const settings = await invoke<Record<string, unknown>>('get_settings');
      await invoke('update_settings', { patch: { ...settings, catBreed: config.id } });
    }
    setStatus(`已应用「${config.name}」到桌面宠物`);
  } catch (err) {
    const ok = await copyText(json);
    setStatus(`应用失败：${String(err)}${ok ? '（已复制 JSON 兜底）' : ''}`, 'err');
  }
}

/* ---------------------------------- 审计 ---------------------------------- */

function audit(): AuditResult {
  const checks: Record<string, boolean> = {};
  const values: Record<string, unknown> = {};

  const ctx2d = c2d.getContext('2d');
  let ink2d = 0;
  if (ctx2d && c2d.width > 0 && c2d.height > 0) {
    const pixels = ctx2d.getImageData(0, 0, c2d.width, c2d.height).data;
    for (let i = 3; i < pixels.length; i += 32) {
      if (pixels[i] > 8) ink2d += 1;
    }
  }
  values.ink2d = ink2d;
  checks.canvas2d = ink2d > 80;

  const renderInfo = (
    engine3d as unknown as {
      renderer?: { info?: { render?: { triangles?: number; calls?: number } } };
    }
  ).renderer?.info?.render;
  const triangles = renderInfo?.triangles ?? 0;
  values.triangles3d = triangles;
  values.calls3d = renderInfo?.calls ?? 0;
  checks.canvas3d = c3d.width > 0 && c3d.height > 0 && triangles > 0;

  const chipCount = detailsChips.querySelectorAll('.chip').length;
  values.detailChips = chipCount;
  checks.details = chipCount >= 3;

  const story = storyInput.value.trim();
  values.storyLength = story.length;
  checks.story = story.length > 0;

  const title = (cardTitle.textContent || '').trim();
  values.title = title;
  checks.title = title.replace(/[—\s]/g, '').length > 0;

  return { pass: Object.values(checks).every(Boolean), checks, values };
}

/* ---------------------------------- 事件 ---------------------------------- */

for (const cat of BUILTIN_WEB_CATS) {
  const option = document.createElement('option');
  option.value = cat.id;
  option.textContent = `${cat.emoji || '🐾'} ${cat.name}`;
  catSelect.append(option);
}

for (const set of SKIN_SETS) {
  const option = document.createElement('option');
  option.value = set.id;
  option.textContent = OUTFIT_LABEL[set.id] ?? set.id;
  outfitSelect.append(option);
}

catSelect.addEventListener('change', () => {
  const cat = BUILTIN_WEB_CATS.find((c) => c.id === catSelect.value);
  if (!cat) return;
  loadConfig(cat, state.outfitId);
  setStatus(`已载入内置伙伴：${cat.name}`);
});

outfitSelect.addEventListener('change', () => {
  state.outfitId = outfitSelect.value;
  applyToEngines();
  setStatus(`已切换套装：${OUTFIT_LABEL[state.outfitId] ?? state.outfitId}`);
});

nameInput.addEventListener('input', () => {
  state.config.name = nameInput.value.trim() || state.config.id;
  renderTitle();
  if (!state.storyTouched) {
    state.story = buildStoryTemplate(state.config, state.details);
    storyInput.value = state.story;
  }
});

storyInput.addEventListener('input', () => {
  state.story = storyInput.value;
  state.storyTouched = true;
});

el<HTMLButtonElement>('btn-load-json').addEventListener('click', () => {
  try {
    const parsed = JSON.parse(jsonInput.value) as unknown;
    loadConfig(normalizeConfig(parsed));
    setStatus(`已加载 JSON：${state.config.name}`);
  } catch (err) {
    setStatus(`JSON 加载失败：${String(err)}`, 'err');
  }
});

el<HTMLButtonElement>('btn-reset').addEventListener('click', () => {
  const base = BUILTIN_WEB_CATS.find((c) => c.id === DEMO_CAT_ID) ?? BUILTIN_WEB_CATS[0];
  loadConfig(cloneConfig(base), DEFAULT_OUTFIT);
  renderSampleSwatches([]);
  setStatus('已重置为演示角色');
});

el<HTMLButtonElement>('btn-copy-json').addEventListener('click', async () => {
  const ok = await copyText(JSON.stringify(state.config, null, 2));
  setStatus(
    ok ? 'CatSkinConfig JSON 已复制' : '复制失败：请在左侧 JSON 文本框里手动全选复制',
    ok ? 'ok' : 'warn',
  );
});

el<HTMLButtonElement>('btn-copy-prompt').addEventListener('click', async () => {
  const ok = await copyText(buildMcpPrompt(state.config, state.story));
  setStatus(
    ok ? 'MCP 提示词已复制，可直接粘给 AI 客户端' : '复制失败：请检查浏览器剪贴板权限后重试',
    ok ? 'ok' : 'warn',
  );
});

el<HTMLButtonElement>('btn-apply').addEventListener('click', () => {
  void applyToDesktop();
});

photoInput.addEventListener('change', () => {
  const file = photoInput.files?.[0];
  if (file) void handlePhoto(file);
});

/* ---------------------------------- 启动 ---------------------------------- */

const initial = readInitial();
loadConfig(initial.config, initial.outfitId);
setStatus('试穿工坊就绪：选猫 / 粘 JSON / 传照片取色，右侧随时复制', 'ok');

tryonWindow.__ready = false;
tryonWindow.__loadCat = (config: CatSkinConfig) => {
  try {
    loadConfig(normalizeConfig(config));
    setStatus(`__loadCat 已载入：${state.config.name}`);
  } catch (err) {
    setStatus(`__loadCat 失败：${String(err)}`, 'err');
  }
};
tryonWindow.__freeze = () => {
  engine2d.stop();
  engine3d.stop();
  setStatus('已冻结渲染循环（__freeze）', 'warn');
};
tryonWindow.__audit = audit;

requestAnimationFrame(() => {
  tryonWindow.__ready = true;
});
