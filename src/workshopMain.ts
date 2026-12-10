import './workshop.css';

import { KeyShibaEngine } from './catEngine';
import { DEFAULT_BUILTIN_CATS, type CatSkinConfig } from './catSkins';

type SkinKey = keyof CatSkinConfig;

interface SegOption {
  value: string;
  label: string;
}

type Field =
  | { kind: 'color'; key: SkinKey; label: string }
  | { kind: 'range'; key: SkinKey; label: string; min: number; max: number; step: number; digits?: number }
  | { kind: 'seg'; key: SkinKey; label: string; options: SegOption[] }
  | { kind: 'switch'; key: SkinKey; label: string };

interface Group {
  title?: string;
  fields: Field[];
}

interface Tab {
  id: string;
  label: string;
  build: () => Group[];
}

const DEFAULT_SKIN: CatSkinConfig = {
  id: 'custom-draft',
  name: '我的小猫',
  builtin: false,
  furColor: '#f4efe4',
  furSecondaryColor: '#e6dccb',
  bellyBibColor: '#fdfbf5',
  outlineColor: '#b6a48d',
  earOuterColor: '#efe6d6',
  earInnerColor: '#e9b7ae',
  noseColor: '#e2a2a2',
  mouthColor: '#8a6a5c',
  blushColor: '#f0aaa2',
  whiskerColor: '#9c8b77',
  eyeColorTop: '#7cb6ef',
  eyeColorBottom: '#2f5f9e',
  pupilColor: '#1b1d22',
  accentColor: '#f0a45c',
  accentSideColor: '#cf7c34',
  pattern: 'bicolor',
  faceShape: 'round',
  earShape: 'cat',
  tailShape: 'default',
  eyeCatchlight: true,
};

const PATTERN_OPTIONS: SegOption[] = [
  { value: 'solid', label: '纯色' },
  { value: 'bicolor', label: '双色' },
  { value: 'tuxedo', label: '燕尾' },
  { value: 'tabby', label: '虎斑' },
  { value: 'calico', label: '三花' },
  { value: 'siamese', label: '重点色' },
];

const FACE_OPTIONS: SegOption[] = [
  { value: 'round', label: '圆脸' },
  { value: 'square', label: '方脸' },
  { value: 'wide', label: '宽脸' },
  { value: 'fox', label: '狐狸' },
  { value: 'oval', label: '鹅蛋' },
];

const EAR_OPTIONS: SegOption[] = [
  { value: 'cat', label: '尖耳' },
  { value: 'round', label: '圆耳' },
  { value: 'tall', label: '高耳' },
  { value: 'small', label: '小耳' },
  { value: 'wide', label: '宽耳' },
  { value: 'folded', label: '折耳' },
  { value: 'floppy', label: '垂耳' },
];

const PUPIL_OPTIONS: SegOption[] = [
  { value: 'oval', label: '椭圆' },
  { value: 'round', label: '圆瞳' },
  { value: 'slit', label: '竖瞳' },
  { value: 'dot', label: '点瞳' },
  { value: 'star', label: '星瞳' },
];

const TAIL_OPTIONS: SegOption[] = [
  { value: 'default', label: '常规' },
  { value: 'curl', label: '卷尾' },
  { value: 'plume', label: '蓬松' },
  { value: 'stub', label: '短尾' },
];

const TABS: Tab[] = [
  {
    id: 'fur',
    label: '毛色',
    build: () => [
      {
        fields: [
          { kind: 'color', key: 'furColor', label: '主毛色' },
          { kind: 'color', key: 'furSecondaryColor', label: '次毛色' },
          { kind: 'color', key: 'bellyBibColor', label: '胸腹' },
          { kind: 'color', key: 'outlineColor', label: '描边' },
        ],
      },
      {
        title: '耳朵',
        fields: [
          { kind: 'color', key: 'earOuterColor', label: '耳背' },
          { kind: 'color', key: 'earInnerColor', label: '耳内' },
        ],
      },
      {
        title: '四肢与爪',
        fields: [
          { kind: 'color', key: 'armColor', label: '手臂' },
          { kind: 'color', key: 'pawColor', label: '爪尖' },
        ],
      },
      {
        title: '五官',
        fields: [
          { kind: 'color', key: 'noseColor', label: '鼻子' },
          { kind: 'color', key: 'mouthColor', label: '嘴' },
          { kind: 'color', key: 'blushColor', label: '腮红' },
          { kind: 'color', key: 'whiskerColor', label: '胡须' },
        ],
      },
    ],
  },
  {
    id: 'pattern',
    label: '花纹',
    build: () => [
      {
        fields: [{ kind: 'seg', key: 'pattern', label: '款式', options: PATTERN_OPTIONS }],
      },
      {
        title: '斑块位置',
        fields: [
          { kind: 'color', key: 'maskColor', label: '面罩' },
          { kind: 'color', key: 'foreheadBridgeColor', label: '额桥' },
          { kind: 'color', key: 'flankColor', label: '侧腹' },
          { kind: 'color', key: 'stripeColor', label: '条纹' },
          { kind: 'color', key: 'calicoPatchColor', label: '三花块' },
        ],
      },
      {
        title: '尾巴花纹',
        fields: [
          { kind: 'switch', key: 'tailStripes', label: '尾巴条纹' },
          { kind: 'switch', key: 'tailFluffy', label: '蓬松尾尖' },
        ],
      },
    ],
  },
  {
    id: 'shape',
    label: '脸型',
    build: () => [
      {
        fields: [
          { kind: 'seg', key: 'faceShape', label: '脸型', options: FACE_OPTIONS },
          { kind: 'range', key: 'headWidth', label: '头宽', min: 0.78, max: 1.32, step: 0.01 },
          { kind: 'range', key: 'jawSquareness', label: '下颌方度', min: 0, max: 1, step: 0.01 },
          { kind: 'range', key: 'bodyChubbiness', label: '体型', min: 0.8, max: 1.25, step: 0.01 },
        ],
      },
      {
        title: '耳朵',
        fields: [
          { kind: 'seg', key: 'earShape', label: '耳型', options: EAR_OPTIONS },
          { kind: 'range', key: 'earScale', label: '耳大小', min: 0.55, max: 1.55, step: 0.01 },
          { kind: 'range', key: 'earSpacing', label: '耳距', min: 0.7, max: 1.35, step: 0.01 },
          { kind: 'range', key: 'earTilt', label: '耳倾', min: -0.45, max: 0.65, step: 0.01 },
        ],
      },
      {
        title: '坐姿',
        fields: [{ kind: 'range', key: 'legLengthScale', label: '腿长', min: 0.45, max: 1.2, step: 0.01 }],
      },
    ],
  },
  {
    id: 'eyes',
    label: '眼睛',
    build: () => [
      {
        fields: [
          { kind: 'color', key: 'eyeColorTop', label: '瞳色上' },
          { kind: 'color', key: 'eyeColorBottom', label: '瞳色下' },
          { kind: 'color', key: 'pupilColor', label: '瞳孔' },
          { kind: 'seg', key: 'pupilShape', label: '瞳孔形状', options: PUPIL_OPTIONS },
        ],
      },
      {
        title: '大小与位置',
        fields: [
          { kind: 'range', key: 'eyeScale', label: '眼睛大小', min: 0.55, max: 1.45, step: 0.01 },
          { kind: 'range', key: 'eyeSpacing', label: '眼距', min: 0.72, max: 1.35, step: 0.01 },
          { kind: 'range', key: 'eyeTilt', label: '眼倾', min: -0.5, max: 0.5, step: 0.01 },
          { kind: 'range', key: 'eyeSquint', label: '半眯', min: 0, max: 0.75, step: 0.01 },
          { kind: 'switch', key: 'eyeCatchlight', label: '眼中高光' },
        ],
      },
    ],
  },
  {
    id: 'tail',
    label: '尾巴',
    build: () => [
      {
        fields: [
          { kind: 'seg', key: 'tailShape', label: '尾型', options: TAIL_OPTIONS },
          { kind: 'color', key: 'tailColor', label: '尾色' },
          { kind: 'color', key: 'tailTipColor', label: '尾尖色' },
          { kind: 'range', key: 'tailLengthScale', label: '尾长', min: 0.6, max: 1.4, step: 0.01 },
        ],
      },
    ],
  },
  { id: 'preset', label: '模板', build: () => [] },
];

function readSkin(skin: CatSkinConfig, key: SkinKey): unknown {
  return (skin as unknown as Record<string, unknown>)[key as string];
}

function writeSkin(skin: CatSkinConfig, key: SkinKey, value: unknown): void {
  (skin as unknown as Record<string, unknown>)[key as string] = value;
}

function cloneSkin(skin: CatSkinConfig): CatSkinConfig {
  return JSON.parse(JSON.stringify(skin)) as CatSkinConfig;
}

function hexToInput(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
}

function toNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`workshop: missing ${selector}`);
  return el;
};

const nameInput = $<HTMLInputElement>('#pet-name');
const authorInput = $<HTMLInputElement>('#pet-author');
const canvas = $<HTMLCanvasElement>('#ws-canvas');
const frame = $<HTMLDivElement>('#canvas-frame');
const tabpanels = $<HTMLDivElement>('#tabpanels');
const undoBtn = $<HTMLButtonElement>('#btn-undo');
const redoBtn = $<HTMLButtonElement>('#btn-redo');
const toastEl = $<HTMLDivElement>('#toast');
const stageSize = $<HTMLSpanElement>('#stage-size');

const engine = new KeyShibaEngine(canvas, { embedded: true, allowDeepSleepFreeze: false });

let skin: CatSkinConfig = cloneSkin(DEFAULT_SKIN);
let currentTab = 'fur';
let history: string[] = [JSON.stringify(skin)];
let cursor = 0;

function applySkin(): void {
  engine.setCatAppearance('black', skin);
  const size = engine.getLogicalSize();
  stageSize.textContent = `${Math.round(size.w)} × ${Math.round(size.h)}`;
}

function syncHistory(): void {
  undoBtn.disabled = cursor <= 0;
  redoBtn.disabled = cursor >= history.length - 1;
}

function pushHistory(): void {
  const snap = JSON.stringify(skin);
  if (snap === history[cursor]) return;
  history = history.slice(0, cursor + 1);
  history.push(snap);
  cursor = history.length - 1;
  syncHistory();
}

function renderPanel(): void {
  tabpanels.textContent = '';
  const tab = TABS.find((t) => t.id === currentTab);
  if (!tab) return;

  if (tab.id === 'preset') {
    const grid = document.createElement('div');
    grid.className = 'ws-presets';
    for (const cat of DEFAULT_BUILTIN_CATS) {
      if (cat.id === 'dafeiyu' || cat.morphology === 'dog') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ws-preset';
      const emoji = document.createElement('span');
      emoji.className = 'ws-preset-emoji';
      emoji.textContent = cat.emoji ?? '🐱';
      const label = document.createElement('span');
      label.textContent = cat.name;
      btn.append(emoji, label);
      btn.addEventListener('click', () => {
        const next = cloneSkin(cat);
        next.id = 'custom-draft';
        next.builtin = false;
        skin = next;
        pushHistory();
        applySkin();
        renderPanel();
        toast(`换成「${cat.name}」了，接着调就行`);
      });
      grid.appendChild(btn);
    }
    tabpanels.appendChild(grid);
    return;
  }

  for (const group of tab.build()) {
    if (group.title) {
      const title = document.createElement('div');
      title.className = 'ws-group-title';
      title.textContent = group.title;
      tabpanels.appendChild(title);
    }
    for (const field of group.fields) {
      tabpanels.appendChild(renderField(field));
    }
  }
}

function renderField(field: Field): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'ws-row';
  const label = document.createElement('span');
  label.className = 'ws-row-label';
  label.textContent = field.label;
  const control = document.createElement('div');
  control.className = 'ws-row-control';
  row.append(label, control);

  if (field.kind === 'color') {
    const fallback = typeof readSkin(skin, 'furColor') === 'string' ? (readSkin(skin, 'furColor') as string) : '#000000';
    const current = hexToInput(readSkin(skin, field.key), fallback);

    const swatch = document.createElement('label');
    swatch.className = 'ws-color';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = current;
    swatch.appendChild(input);

    const hex = document.createElement('span');
    hex.className = 'ws-hex';
    hex.textContent = current;

    input.addEventListener('input', () => {
      writeSkin(skin, field.key, input.value);
      hex.textContent = input.value;
      applySkin();
    });
    input.addEventListener('change', () => pushHistory());

    control.append(swatch, hex);
    return row;
  }

  if (field.kind === 'range') {
    const value = toNumber(readSkin(skin, field.key), field.min);
    const digits = field.digits ?? 2;

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'ws-range';
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(value);

    const out = document.createElement('span');
    out.className = 'ws-range-val';
    out.textContent = value.toFixed(digits);

    input.addEventListener('input', () => {
      const next = Number(input.value);
      writeSkin(skin, field.key, next);
      out.textContent = next.toFixed(digits);
      applySkin();
    });
    input.addEventListener('change', () => pushHistory());

    control.append(input, out);
    return row;
  }

  if (field.kind === 'seg') {
    const wrap = document.createElement('div');
    wrap.className = 'ws-seg';
    const current = String(readSkin(skin, field.key) ?? field.options[0].value);
    for (const option of field.options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ws-seg-btn';
      btn.textContent = option.label;
      if (option.value === current) btn.classList.add('active');
      btn.addEventListener('click', () => {
        writeSkin(skin, field.key, option.value);
        for (const sibling of wrap.children) sibling.classList.remove('active');
        btn.classList.add('active');
        pushHistory();
        applySkin();
      });
      wrap.appendChild(btn);
    }
    control.appendChild(wrap);
    return row;
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ws-switch';
  btn.setAttribute('role', 'switch');
  const on = Boolean(readSkin(skin, field.key));
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
  if (on) btn.classList.add('active');
  btn.addEventListener('click', () => {
    const next = !btn.classList.contains('active');
    writeSkin(skin, field.key, next);
    btn.classList.toggle('active', next);
    btn.setAttribute('aria-checked', next ? 'true' : 'false');
    pushHistory();
    applySkin();
  });
  control.appendChild(btn);
  return row;
}

function step(delta: number): void {
  const next = cursor + delta;
  if (next < 0 || next >= history.length) return;
  cursor = next;
  skin = JSON.parse(history[cursor]) as CatSkinConfig;
  applySkin();
  renderPanel();
  syncHistory();
}

function hueHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  const table: [number, number, number][] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  const [r, g, b] = table[Math.floor(hue / 60) % 6];
  const to = (v: number): string =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function randomSkin(): void {
  const hue = Math.random() * 360;
  const pale = Math.random() < 0.45;
  const fur = pale ? hueHex(hue, 22, 88) : hueHex(hue, 45, 45);
  const next = cloneSkin(skin);
  next.furColor = fur;
  next.furSecondaryColor = pale ? hueHex(hue, 26, 78) : hueHex(hue, 42, 34);
  next.bellyBibColor = hueHex(hue, 20, 96);
  next.earOuterColor = fur;
  next.earInnerColor = hueHex(hue + 340, 55, 78);
  next.earTipColor = next.furSecondaryColor;
  next.outlineColor = hueHex(hue, 25, 32);
  next.maskColor = next.furSecondaryColor;
  next.stripeColor = next.furSecondaryColor;
  next.tailColor = fur;
  next.tailTipColor = next.furSecondaryColor;
  next.pawColor = next.bellyBibColor;
  next.eyeColorTop = hueHex(hue + 150, 62, 68);
  next.eyeColorBottom = hueHex(hue + 170, 68, 42);
  next.pupilColor = '#1b1d22';
  writeSkin(next, 'pattern', PATTERN_OPTIONS[Math.floor(Math.random() * PATTERN_OPTIONS.length)].value);
  writeSkin(next, 'faceShape', FACE_OPTIONS[Math.floor(Math.random() * FACE_OPTIONS.length)].value);
  writeSkin(next, 'earShape', EAR_OPTIONS[Math.floor(Math.random() * EAR_OPTIONS.length)].value);
  writeSkin(next, 'tailShape', TAIL_OPTIONS[Math.floor(Math.random() * TAIL_OPTIONS.length)].value);
  next.headWidth = 0.9 + Math.random() * 0.36;
  next.eyeScale = 0.8 + Math.random() * 0.5;
  next.bodyChubbiness = 0.88 + Math.random() * 0.28;
  next.tailStripes = Math.random() < 0.5;
  skin = next;
  pushHistory();
  applySkin();
  renderPanel();
  toast('换了一只，喜欢就留下');
}

function fileNameFor(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '').trim();
  return `${cleaned || 'my-cat'}.kspet`;
}

function savePet(): void {
  const name = nameInput.value.trim() || '我的小猫';
  const author = authorInput.value.trim();
  const id = `custom-${Date.now().toString(36)}`;
  const pet = {
    format: 'kspet',
    version: 1,
    kind: '2d',
    name,
    author,
    license: '',
    createdAt: new Date().toISOString(),
    skin: { ...skin, id, name, builtin: false },
  };
  const blob = new Blob([JSON.stringify(pet, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileNameFor(name);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('保存好了，把文件拖进宠物窗口就能用');
}

let toastTimer = 0;
function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

$<HTMLButtonElement>('#btn-undo').addEventListener('click', () => step(-1));
$<HTMLButtonElement>('#btn-redo').addEventListener('click', () => step(1));
$<HTMLButtonElement>('#btn-random').addEventListener('click', randomSkin);
$<HTMLButtonElement>('#btn-save').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-save-foot').addEventListener('click', savePet);
$<HTMLButtonElement>('#btn-reset').addEventListener('click', () => {
  skin = cloneSkin(DEFAULT_SKIN);
  pushHistory();
  applySkin();
  renderPanel();
  toast('已经恢复成素胚');
});

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-tab'))) {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab ?? 'fur';
    for (const sibling of Array.from(document.querySelectorAll('.ws-tab'))) sibling.classList.remove('active');
    btn.classList.add('active');
    renderPanel();
  });
}

for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.ws-chip'))) {
  btn.addEventListener('click', () => {
    const bg = btn.dataset.bg ?? 'cream';
    frame.className = `ws-canvas-frame bg-${bg}`;
    for (const sibling of Array.from(document.querySelectorAll('.ws-chip'))) sibling.classList.remove('active');
    btn.classList.add('active');
  });
}

nameInput.addEventListener('change', () => {
  skin.name = nameInput.value.trim() || '我的小猫';
});

canvas.addEventListener('pointerdown', (event) => {
  engine.onCatTapAtClientPoint(event.clientX, event.clientY);
});

window.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== 'z') return;
  event.preventDefault();
  step(event.shiftKey ? 1 : -1);
});

applySkin();
renderPanel();
syncHistory();
engine.start();
requestAnimationFrame(() => engine.resize());
window.addEventListener('beforeunload', () => engine.stop());
